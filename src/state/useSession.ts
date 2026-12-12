import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  PromptAttachmentManifestEntry,
  PromptTemplate,
  ReferenceLink,
  SaveStatus,
  ScreenshotAttachment,
  ScreenshotRole,
  SessionPayload,
  SessionPayloadScreenshot,
  SessionState,
  ThemeMode,
  Update,
} from '../types/session';
import { DEFAULT_PROMPT_TEMPLATE } from '../utils/prompt-generator';
import {
  DEFAULT_THEME,
  applyThemeToDocument,
  readCachedThemeFromStorage,
  resolveThemeMode,
} from '../utils/theme';
import {
  MAX_REFERENCES_PER_UPDATE,
  MAX_SCREENSHOTS_PER_UPDATE,
  createScreenshotAttachment,
  createUpdate,
  hasDuplicateReferenceUrl,
  isValidUpdate,
  syncUpdateLegacyScreenshot,
  toggleAttachmentRoleInUpdate,
  updateReferenceLinkInList,
  validateReferenceUrl,
} from '../utils/update-model';
import type { CreateUpdateInit } from '../utils/update-model';

const SAVE_DEBOUNCE_MS = 500;

export const createEmptySession = (
  theme: ThemeMode = DEFAULT_THEME,
): SessionState => ({
  updates: [],
  summary: '',
  generatedPrompt: '',
  selectedTemplate: DEFAULT_PROMPT_TEMPLATE,
  promptSnapshotHash: '',
  attachmentManifest: [],
  theme,
});

const toPayloadScreenshots = (
  shots: readonly ScreenshotAttachment[],
  stored: Set<string>,
): SessionPayloadScreenshot[] =>
  shots.map((shot) => {
    const alreadyStored = shot.dataUrl.length > 0 && stored.has(shot.id);
    return {
      id: shot.id,
      role: shot.role,
      dataUrl: alreadyStored ? null : shot.dataUrl,
      stored: alreadyStored,
      createdAt: shot.createdAt,
    };
  });

/**
 * Screenshots already on disk are marked `stored: true` with `dataUrl: null`
 * instead of re-sending the base64 payload on every autosave.
 */
export const buildPayload = (
  state: SessionState,
  stored: Set<string>,
): SessionPayload => ({
  summary: state.summary,
  generatedPrompt: state.generatedPrompt ?? '',
  selectedTemplate: state.selectedTemplate ?? DEFAULT_PROMPT_TEMPLATE,
  promptSnapshotHash: state.promptSnapshotHash ?? '',
  attachmentManifest: state.attachmentManifest ?? [],
  theme: state.theme ?? DEFAULT_THEME,
  updates: state.updates.map((update) => {
    const evidenceScreenshots = toPayloadScreenshots(update.evidenceScreenshots, stored);
    const referenceScreenshots = toPayloadScreenshots(update.referenceScreenshots, stored);
    const firstStored =
      evidenceScreenshots[0]?.stored ??
      referenceScreenshots[0]?.stored ??
      (update.screenshot !== null && stored.has(update.id));

    return {
      id: update.id,
      createdAt: update.createdAt,
      note: update.note,
      evidenceScreenshots,
      referenceScreenshots,
      referenceUrls: update.referenceUrls,
      screenshot: firstStored ? null : update.screenshot,
      screenshotStored: Boolean(firstStored),
    };
  }),
});

export interface ReferenceUrlActionResult {
  ok: boolean;
  link?: ReferenceLink;
  error?: string;
}

export interface SaveGeneratedPromptSnapshot {
  prompt: string;
  template: PromptTemplate;
  snapshotHash: string;
  manifest: PromptAttachmentManifestEntry[];
}

export const useSession = () => {
  const [session, setSession] = useState<SessionState>(() =>
    createEmptySession(readCachedThemeFromStorage()),
  );
  const [restoredPreviousSession, setRestoredPreviousSession] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  // Autosave stays parked until the initial load finishes, otherwise the empty
  // starting state would overwrite the session we are about to restore.
  const readyRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const storedShotsRef = useRef<Set<string>>(new Set());
  const sessionRef = useRef(session);
  const saveGenerationRef = useRef(0);

  const persist = useCallback(async (state: SessionState) => {
    const gen = ++saveGenerationRef.current;
    setSaveStatus('saving');
    setSaveError(null);

    try {
      const result = await window.quickUpdate.saveSession(
        buildPayload(state, storedShotsRef.current),
      );

      if (result.ok) {
        storedShotsRef.current = new Set(result.storedIds ?? []);
        if (gen === saveGenerationRef.current) {
          setSaveStatus('saved');
        }
      } else {
        // The in-memory session stays untouched so the meeting can continue.
        console.warn('[quick-update] Session was not saved:', result.error);
        if (gen === saveGenerationRef.current) {
          setSaveStatus('error');
          setSaveError(result.error ?? 'Could not save session.');
        }
      }
    } catch (error) {
      console.warn('[quick-update] Session save threw an error:', error);
      if (gen === saveGenerationRef.current) {
        setSaveStatus('error');
        setSaveError('Could not save session.');
      }
    }
  }, []);

  /**
   * Immediately cancels any pending debounce timer and writes the latest state to disk.
   * Used when committing a new update, toggling theme, or preparing to close the window.
   */
  const flushSave = useCallback(
    (nextState?: SessionState) => {
      const stateToSave = nextState ?? sessionRef.current;
      sessionRef.current = stateToSave;
      if (!readyRef.current) return;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      void persist(stateToSave);
    },
    [persist],
  );

  useEffect(() => {
    let cancelled = false;

    window.quickUpdate
      .loadSession()
      .then((loaded) => {
        if (cancelled) return;

        const loadedTheme = resolveThemeMode(
          loaded.theme ?? readCachedThemeFromStorage(),
        );
        applyThemeToDocument(loadedTheme);

        const normalizedLoaded: SessionState = {
          ...loaded,
          theme: loadedTheme,
        };

        const hasSavedContent =
          normalizedLoaded.updates.length > 0 ||
          normalizedLoaded.summary.trim().length > 0 ||
          (normalizedLoaded.generatedPrompt ?? '').trim().length > 0;

        if (!hasSavedContent) {
          sessionRef.current = normalizedLoaded;
          setSession(normalizedLoaded);
          return;
        }

        const initialStoredIds = new Set<string>();
        for (const update of normalizedLoaded.updates) {
          if (update.screenshot !== null) initialStoredIds.add(update.id);
          for (const shot of update.evidenceScreenshots) {
            if (shot.dataUrl) initialStoredIds.add(shot.id);
          }
          for (const shot of update.referenceScreenshots) {
            if (shot.dataUrl) initialStoredIds.add(shot.id);
          }
        }

        storedShotsRef.current = initialStoredIds;
        sessionRef.current = normalizedLoaded;
        setSession(normalizedLoaded);
        setSaveStatus('saved');
        setRestoredPreviousSession(true);
      })
      .catch((error) => {
        console.warn('[quick-update] Could not restore the previous session:', error);
      })
      .finally(() => {
        if (!cancelled) readyRef.current = true;
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    sessionRef.current = session;
    if (!readyRef.current) return;

    setSaveStatus('saving');
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void persist(session);
    }, SAVE_DEBOUNCE_MS);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [session, persist]);

  // Flush pending debounced save on beforeunload and when main process signals PREPARE_CLOSE.
  useEffect(() => {
    const flush = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (readyRef.current) {
        void persist(sessionRef.current);
      }
    };

    window.addEventListener('beforeunload', flush);
    const unsubscribePrepareClose = window.quickUpdate.onPrepareClose?.(flush);

    return () => {
      window.removeEventListener('beforeunload', flush);
      unsubscribePrepareClose?.();
    };
  }, [persist]);

  const addUpdate = useCallback(
    (screenshot: string | null, role: ScreenshotRole = 'evidence'): string => {
      const update: Update = createUpdate({
        screenshot,
        screenshotRole: role,
      });
      setSession((prev) => {
        const next = { ...prev, updates: [...prev.updates, update] };
        flushSave(next);
        return next;
      });
      return update.id;
    },
    [flushSave],
  );

  /**
   * Commits a rich update constructed in the Quick Capture draft composer and
   * flushes it to disk immediately so rapid consecutive captures or immediate
   * window closure never lose the new update.
   */
  const addCapturedUpdate = useCallback(
    (init: CreateUpdateInit): Update | null => {
      const update = createUpdate(init);
      if (!isValidUpdate(update)) return null;

      setSession((prev) => {
        const next = { ...prev, updates: [...prev.updates, update] };
        flushSave(next);
        return next;
      });
      return update;
    },
    [flushSave],
  );

  const removeUpdate = useCallback((id: string) => {
    setSession((prev) => ({
      ...prev,
      updates: prev.updates.filter((update) => update.id !== id),
    }));
  }, []);

  const setNote = useCallback((id: string, note: string) => {
    setSession((prev) => ({
      ...prev,
      updates: prev.updates.map((update) =>
        update.id === id ? { ...update, note } : update,
      ),
    }));
  }, []);

  const addScreenshot = useCallback(
    (updateId: string, dataUrl: string, role: ScreenshotRole = 'evidence'): string | null => {
      const currentUpdate = sessionRef.current.updates.find(
        (update) => update.id === updateId,
      );
      if (!currentUpdate) return null;

      const targetList =
        role === 'reference'
          ? currentUpdate.referenceScreenshots
          : currentUpdate.evidenceScreenshots;
      if (targetList.length >= MAX_SCREENSHOTS_PER_UPDATE) return null;

      const attachment = createScreenshotAttachment(dataUrl, role);

      setSession((prev) => ({
        ...prev,
        updates: prev.updates.map((update) => {
          if (update.id !== updateId) return update;

          const list =
            role === 'reference'
              ? update.referenceScreenshots
              : update.evidenceScreenshots;
          if (list.length >= MAX_SCREENSHOTS_PER_UPDATE) return update;

          const nextEvidence =
            role === 'evidence'
              ? [...update.evidenceScreenshots, attachment]
              : update.evidenceScreenshots;
          const nextReference =
            role === 'reference'
              ? [...update.referenceScreenshots, attachment]
              : update.referenceScreenshots;

          return syncUpdateLegacyScreenshot({
            ...update,
            evidenceScreenshots: nextEvidence,
            referenceScreenshots: nextReference,
          });
        }),
      }));

      return attachment.id;
    },
    [],
  );

  /**
   * Removes either a specific screenshot attachment by `attachmentId` or, when omitted,
   * removes the primary screenshot on the update (backward-compatible with existing UI).
   */
  const removeScreenshot = useCallback((updateId: string, attachmentId?: string) => {
    setSession((prev) => ({
      ...prev,
      updates: prev.updates.map((update) => {
        if (update.id !== updateId) return update;

        if (attachmentId) {
          return syncUpdateLegacyScreenshot({
            ...update,
            evidenceScreenshots: update.evidenceScreenshots.filter(
              (shot) => shot.id !== attachmentId,
            ),
            referenceScreenshots: update.referenceScreenshots.filter(
              (shot) => shot.id !== attachmentId,
            ),
          });
        }

        if (update.evidenceScreenshots.length > 0) {
          return syncUpdateLegacyScreenshot({
            ...update,
            evidenceScreenshots: update.evidenceScreenshots.slice(1),
          });
        }

        if (update.referenceScreenshots.length > 0) {
          return syncUpdateLegacyScreenshot({
            ...update,
            referenceScreenshots: update.referenceScreenshots.slice(1),
          });
        }

        return { ...update, screenshot: null };
      }),
    }));
  }, []);

  const setScreenshotRole = useCallback(
    (updateId: string, attachmentId: string, nextRole?: ScreenshotRole) => {
      setSession((prev) => ({
        ...prev,
        updates: prev.updates.map((update) =>
          update.id === updateId
            ? toggleAttachmentRoleInUpdate(update, attachmentId, nextRole)
            : update,
        ),
      }));
    },
    [],
  );

  const addReferenceUrl = useCallback(
    (updateId: string, rawUrl: string, rawLabel?: string): ReferenceUrlActionResult => {
      const validation = validateReferenceUrl(rawUrl, rawLabel);
      if (!validation.ok || !validation.url) {
        return { ok: false, error: validation.error ?? 'Invalid reference URL.' };
      }

      const currentUpdate = sessionRef.current.updates.find(
        (update) => update.id === updateId,
      );
      if (!currentUpdate) {
        return { ok: false, error: 'Update not found.' };
      }

      if (currentUpdate.referenceUrls.length >= MAX_REFERENCES_PER_UPDATE) {
        return { ok: false, error: 'Maximum reference URLs reached for this update.' };
      }

      if (hasDuplicateReferenceUrl(currentUpdate.referenceUrls, validation.url)) {
        return { ok: false, error: 'This reference URL has already been added.' };
      }

      const newLink: ReferenceLink = {
        id: crypto.randomUUID(),
        url: validation.url,
        ...(validation.label !== undefined ? { label: validation.label } : {}),
      };

      setSession((prev) => ({
        ...prev,
        updates: prev.updates.map((update) => {
          if (update.id !== updateId) return update;
          if (hasDuplicateReferenceUrl(update.referenceUrls, newLink.url)) return update;
          return {
            ...update,
            referenceUrls: [...update.referenceUrls, newLink],
          };
        }),
      }));

      return { ok: true, link: newLink };
    },
    [],
  );

  const updateReferenceUrl = useCallback(
    (
      updateId: string,
      referenceId: string,
      rawUrl: string,
      rawLabel?: string,
    ): ReferenceUrlActionResult => {
      const currentUpdate = sessionRef.current.updates.find(
        (update) => update.id === updateId,
      );
      if (!currentUpdate) {
        return { ok: false, error: 'Update not found.' };
      }

      const edited = updateReferenceLinkInList(
        currentUpdate.referenceUrls,
        referenceId,
        rawUrl,
        rawLabel,
      );
      if (!edited.ok || !edited.links) {
        return { ok: false, error: edited.error ?? 'Invalid reference URL.' };
      }

      setSession((prev) => ({
        ...prev,
        updates: prev.updates.map((update) => {
          if (update.id !== updateId) return update;
          const res = updateReferenceLinkInList(
            update.referenceUrls,
            referenceId,
            rawUrl,
            rawLabel,
          );
          if (!res.ok || !res.links) return update;
          return {
            ...update,
            referenceUrls: res.links,
          };
        }),
      }));

      return { ok: true, link: edited.link };
    },
    [],
  );

  const removeReferenceUrl = useCallback((updateId: string, referenceId: string) => {
    setSession((prev) => ({
      ...prev,
      updates: prev.updates.map((update) =>
        update.id === updateId
          ? {
              ...update,
              referenceUrls: update.referenceUrls.filter(
                (entry) => entry.id !== referenceId,
              ),
            }
          : update,
      ),
    }));
  }, []);

  /** Preserves legacy summary field without overwriting it when editing generated prompts. */
  const setSummary = useCallback((summary: string) => {
    setSession((prev) => ({ ...prev, summary }));
  }, []);

  const setGeneratedPrompt = useCallback((generatedPrompt: string) => {
    setSession((prev) => ({ ...prev, generatedPrompt }));
  }, []);

  const setSelectedTemplate = useCallback((selectedTemplate: PromptTemplate) => {
    setSession((prev) => ({ ...prev, selectedTemplate }));
  }, []);

  const setTheme = useCallback(
    (nextTheme: ThemeMode) => {
      const resolved = resolveThemeMode(nextTheme);
      applyThemeToDocument(resolved);
      setSession((prev) => {
        const next: SessionState = { ...prev, theme: resolved };
        flushSave(next);
        return next;
      });
    },
    [flushSave],
  );

  const saveGeneratedPromptSnapshot = useCallback(
    (snapshot: SaveGeneratedPromptSnapshot) => {
      setSession((prev) => {
        const next: SessionState = {
          ...prev,
          generatedPrompt: snapshot.prompt,
          selectedTemplate: snapshot.template,
          promptSnapshotHash: snapshot.snapshotHash,
          attachmentManifest: snapshot.manifest,
        };
        flushSave(next);
        return next;
      });
    },
    [flushSave],
  );

  const clearSession = useCallback(async () => {
    // Drop the queued autosave first, then clear. Main serialises disk work, so
    // any save already in flight is applied before the delete, never after it.
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    storedShotsRef.current = new Set();

    const result = await window.quickUpdate.clearSession();
    if (!result.ok) {
      console.warn('[quick-update] Saved session was not cleared:', result.error);
      setSaveStatus('error');
      setSaveError(result.error ?? 'Could not clear session.');
    } else {
      setSaveStatus('idle');
      setSaveError(null);
    }

    const currentTheme = sessionRef.current.theme ?? DEFAULT_THEME;
    const empty = createEmptySession(currentTheme);
    sessionRef.current = empty;
    setSession(empty);
  }, []);

  return {
    session,
    restoredPreviousSession,
    saveStatus,
    saveError,
    flushSave,
    addUpdate,
    addCapturedUpdate,
    removeUpdate,
    setNote,
    addScreenshot,
    removeScreenshot,
    setScreenshotRole,
    addReferenceUrl,
    updateReferenceUrl,
    removeReferenceUrl,
    setSummary,
    setGeneratedPrompt,
    setSelectedTemplate,
    setTheme,
    saveGeneratedPromptSnapshot,
    clearSession,
  };
};
