import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TitleBar from './components/TitleBar';
import QuickCapture from './components/QuickCapture';
import type { QuickCaptureDraft } from './components/QuickCapture';
import EmptyState from './components/EmptyState';
import UpdateCard from './components/UpdateCard';
import SummaryPanel from './components/SummaryPanel';
import Toast from './components/Toast';
import ConfirmDialog from './components/ConfirmDialog';
import ScreenshotPreviewModal from './components/ScreenshotPreviewModal';
import type { PreviewScreenshotItem } from './components/ScreenshotPreviewModal';
import { useSession } from './state/useSession';
import type {
  PromptTemplate,
  ReferenceLink,
  ScreenshotAttachment,
  ScreenshotRole,
  ThemeMode,
  Update,
  WorkspaceView,
} from './types/session';
import { findImageInClipboard, readFileAsDataUrl } from './utils/clipboard';
import {
  DEFAULT_PROMPT_TEMPLATE,
  generateLocalPrompt,
  isPromptSnapshotStale,
  resolvePromptWorkspaceEntryAction,
} from './utils/prompt-generator';
import {
  resolveManifestAttachments,
  validateImageDataUrl,
} from './utils/screenshot-export';
import type { ResolvedManifestAttachment } from './utils/screenshot-export';
import {
  DEFAULT_THEME,
  getNextThemeMode,
  resolveThemeMode,
} from './utils/theme';
import {
  MAX_REFERENCES_PER_UPDATE,
  MAX_SCREENSHOTS_PER_UPDATE,
  assignAttachmentLabels,
  countCommittedScreenshots,
  createScreenshotAttachment,
  createUpdate,
  hasDuplicateReferenceUrl,
  isValidReferenceUrl,
  isValidUpdate,
  toggleAttachmentRoleInUpdate,
  updateReferenceLinkInList,
  validateReferenceUrl,
} from './utils/update-model';

const createEmptyDraft = (): QuickCaptureDraft => ({
  note: '',
  evidenceScreenshots: [],
  referenceScreenshots: [],
  referenceUrls: [],
});

const App = () => {
  const [activeView, setActiveView] = useState<WorkspaceView>('capture');
  const [pinned, setPinned] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [pendingRegenerateTemplate, setPendingRegenerateTemplate] =
    useState<PromptTemplate | null>(null);
  const [focusUpdateId, setFocusUpdateId] = useState<string | null>(null);
  const [activeTargetId, setActiveTargetId] = useState<string | null>(null);
  const [draft, setDraft] = useState<QuickCaptureDraft>(createEmptyDraft);
  const [pendingUrlValue, setPendingUrlValue] = useState('');
  const [pendingLabelValue, setPendingLabelValue] = useState('');
  const [pendingUrlError, setPendingUrlError] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<PreviewScreenshotItem | null>(null);
  const [promptManuallyEdited, setPromptManuallyEdited] = useState(false);

  const captureListRef = useRef<HTMLDivElement>(null);
  const savedCaptureScrollTopRef = useRef(0);
  const draftClosingCommittedRef = useRef(false);

  const activeViewRef = useRef(activeView);
  activeViewRef.current = activeView;

  const draftRef = useRef(draft);
  draftRef.current = draft;

  const pendingUrlRef = useRef(pendingUrlValue);
  pendingUrlRef.current = pendingUrlValue;

  const pendingLabelRef = useRef(pendingLabelValue);
  pendingLabelRef.current = pendingLabelValue;

  const activeTargetIdRef = useRef(activeTargetId);
  activeTargetIdRef.current = activeTargetId;

  const {
    session,
    restoredPreviousSession,
    saveStatus,
    saveError,
    addCapturedUpdate,
    removeUpdate,
    setNote,
    addScreenshot,
    removeScreenshot,
    setScreenshotRole,
    addReferenceUrl,
    updateReferenceUrl,
    removeReferenceUrl,
    setGeneratedPrompt,
    setSelectedTemplate,
    setTheme,
    saveGeneratedPromptSnapshot,
    clearSession,
  } = useSession();

  const currentTheme: ThemeMode = resolveThemeMode(
    session.theme ?? DEFAULT_THEME,
  );

  useEffect(() => {
    window.quickUpdate.getAlwaysOnTop().then(setPinned);
  }, []);

  useEffect(() => {
    if (restoredPreviousSession) setToast('Previous session restored.');
  }, [restoredPreviousSession]);

  // Restore scroll position when returning to the Capture workspace.
  useEffect(() => {
    if (activeView === 'capture' && captureListRef.current) {
      captureListRef.current.scrollTop = savedCaptureScrollTopRef.current;
    }
  }, [activeView]);

  const dismissToast = useCallback(() => setToast(null), []);
  const clearFocusRequest = useCallback(() => setFocusUpdateId(null), []);

  const handleTogglePin = async () => {
    setPinned(await window.quickUpdate.toggleAlwaysOnTop());
  };

  const handleToggleTheme = useCallback(() => {
    const nextTheme = getNextThemeMode(currentTheme);
    setTheme(nextTheme);
  }, [currentTheme, setTheme]);

  // Global deterministic attachment labels across all committed updates (E01, E02, R01, R02...).
  const attachmentLabelMap = useMemo(() => {
    const assigned = assignAttachmentLabels(session.updates);
    const map = new Map<string, string>();
    for (const item of assigned) {
      map.set(item.attachmentId, item.label);
    }
    return map;
  }, [session.updates]);

  const committedShotCounts = useMemo(
    () => countCommittedScreenshots(session.updates),
    [session.updates],
  );

  const isDraftValid = useMemo(
    () =>
      isValidUpdate(
        createUpdate({
          note: draft.note,
          evidenceScreenshots: draft.evidenceScreenshots,
          referenceScreenshots: draft.referenceScreenshots,
          referenceUrls: draft.referenceUrls,
        }),
      ),
    [draft],
  );

  // --- Draft manipulation helpers ---

  const handleDraftNoteChange = useCallback((note: string) => {
    setDraft((prev) => ({ ...prev, note }));
  }, []);

  const attachScreenshotToDraft = useCallback(
    (dataUrl: string, role: ScreenshotRole): boolean => {
      const validation = validateImageDataUrl(dataUrl);
      if (!validation.ok) {
        setToast(validation.error ?? 'Unsupported or oversized screenshot.');
        return false;
      }

      const currentDraft = draftRef.current;
      const targetList =
        role === 'reference'
          ? currentDraft.referenceScreenshots
          : currentDraft.evidenceScreenshots;

      if (targetList.length >= MAX_SCREENSHOTS_PER_UPDATE) {
        setToast('Maximum screenshots reached for this draft.');
        return false;
      }

      const attachment = createScreenshotAttachment(dataUrl, role);
      setDraft((prev) => ({
        ...prev,
        evidenceScreenshots:
          role === 'evidence'
            ? [...prev.evidenceScreenshots, attachment]
            : prev.evidenceScreenshots,
        referenceScreenshots:
          role === 'reference'
            ? [...prev.referenceScreenshots, attachment]
            : prev.referenceScreenshots,
      }));
      return true;
    },
    [],
  );

  const handleToggleDraftScreenshotRole = useCallback((attachmentId: string) => {
    setDraft((prev) => {
      const tempUpdate = createUpdate({
        note: prev.note,
        evidenceScreenshots: prev.evidenceScreenshots,
        referenceScreenshots: prev.referenceScreenshots,
        referenceUrls: prev.referenceUrls,
      });
      const switched = toggleAttachmentRoleInUpdate(tempUpdate, attachmentId);
      return {
        ...prev,
        evidenceScreenshots: switched.evidenceScreenshots,
        referenceScreenshots: switched.referenceScreenshots,
      };
    });

    setPreviewItem((prev) =>
      prev && prev.id === attachmentId
        ? {
            ...prev,
            role: prev.role === 'evidence' ? 'reference' : 'evidence',
          }
        : prev,
    );
  }, []);

  const handleRemoveDraftScreenshot = useCallback((attachmentId: string) => {
    setDraft((prev) => ({
      ...prev,
      evidenceScreenshots: prev.evidenceScreenshots.filter(
        (shot) => shot.id !== attachmentId,
      ),
      referenceScreenshots: prev.referenceScreenshots.filter(
        (shot) => shot.id !== attachmentId,
      ),
    }));
  }, []);

  const handleAddDraftReferenceUrl = useCallback(
    (
      rawUrl: string,
      rawLabel?: string,
    ): { ok: boolean; link?: ReferenceLink; error?: string } => {
      const validation = validateReferenceUrl(rawUrl, rawLabel);
      if (!validation.ok || !validation.url) {
        const err = validation.error ?? 'Invalid reference URL.';
        setPendingUrlError(err);
        return { ok: false, error: err };
      }

      const currentLinks = draftRef.current.referenceUrls;
      if (currentLinks.length >= MAX_REFERENCES_PER_UPDATE) {
        const err = 'Maximum reference URLs reached for this update.';
        setPendingUrlError(err);
        return { ok: false, error: err };
      }

      if (hasDuplicateReferenceUrl(currentLinks, validation.url)) {
        const err = 'This reference URL has already been added.';
        setPendingUrlError(err);
        return { ok: false, error: err };
      }

      const newLink: ReferenceLink = {
        id: crypto.randomUUID(),
        url: validation.url,
        ...(validation.label !== undefined ? { label: validation.label } : {}),
      };

      setDraft((prev) => {
        if (hasDuplicateReferenceUrl(prev.referenceUrls, newLink.url)) return prev;
        return {
          ...prev,
          referenceUrls: [...prev.referenceUrls, newLink],
        };
      });
      setPendingUrlError(null);

      return { ok: true, link: newLink };
    },
    [],
  );

  const handleUpdateDraftReferenceUrl = useCallback(
    (
      referenceId: string,
      rawUrl: string,
      rawLabel?: string,
    ): { ok: boolean; error?: string } => {
      const edited = updateReferenceLinkInList(
        draftRef.current.referenceUrls,
        referenceId,
        rawUrl,
        rawLabel,
      );
      if (!edited.ok || !edited.links) {
        return { ok: false, error: edited.error ?? 'Invalid reference URL.' };
      }

      setDraft((prev) => {
        const res = updateReferenceLinkInList(
          prev.referenceUrls,
          referenceId,
          rawUrl,
          rawLabel,
        );
        if (!res.ok || !res.links) return prev;
        return {
          ...prev,
          referenceUrls: res.links,
        };
      });

      return { ok: true };
    },
    [],
  );

  const handleRemoveDraftReferenceUrl = useCallback((referenceId: string) => {
    setDraft((prev) => ({
      ...prev,
      referenceUrls: prev.referenceUrls.filter((link) => link.id !== referenceId),
    }));
  }, []);

  const handleCommitDraft = useCallback(() => {
    const current = draftRef.current;
    const saved = addCapturedUpdate({
      note: current.note,
      evidenceScreenshots: current.evidenceScreenshots,
      referenceScreenshots: current.referenceScreenshots,
      referenceUrls: current.referenceUrls,
    });

    if (!saved) {
      setToast('Add a note, screenshot or valid URL first.');
      return;
    }

    setDraft(createEmptyDraft());
    setPendingUrlValue('');
    setPendingLabelValue('');
    setPendingUrlError(null);
    setActiveTargetId(null);
    setToast('Update added.');
  }, [addCapturedUpdate]);

  // Ensure any unsaved valid draft is committed exactly once on window close
  // (whether triggered by PREPARE_CLOSE IPC or beforeunload).
  useEffect(() => {
    const flushUnsavedDraft = () => {
      if (draftClosingCommittedRef.current) return;

      const current = draftRef.current;
      let referenceUrls = current.referenceUrls;
      const rawPendingUrl = pendingUrlRef.current.trim();
      if (rawPendingUrl.length > 0) {
        const validated = validateReferenceUrl(rawPendingUrl, pendingLabelRef.current);
        if (
          validated.ok &&
          validated.url &&
          !hasDuplicateReferenceUrl(referenceUrls, validated.url)
        ) {
          referenceUrls = [
            ...referenceUrls,
            {
              id: crypto.randomUUID(),
              url: validated.url,
              ...(validated.label !== undefined ? { label: validated.label } : {}),
            },
          ];
        }
      }

      const candidate = createUpdate({
        note: current.note,
        evidenceScreenshots: current.evidenceScreenshots,
        referenceScreenshots: current.referenceScreenshots,
        referenceUrls,
      });
      if (isValidUpdate(candidate)) {
        draftClosingCommittedRef.current = true;
        addCapturedUpdate({
          note: current.note,
          evidenceScreenshots: current.evidenceScreenshots,
          referenceScreenshots: current.referenceScreenshots,
          referenceUrls,
        });
      }
    };

    window.addEventListener('beforeunload', flushUnsavedDraft);
    const unsubscribePrepareClose =
      window.quickUpdate.onPrepareClose?.(flushUnsavedDraft);

    return () => {
      window.removeEventListener('beforeunload', flushUnsavedDraft);
      unsubscribePrepareClose?.();
    };
  }, [addCapturedUpdate]);

  // --- Clipboard image routing (scoped to Capture workspace) ---

  const routeImageDataUrl = useCallback(
    (
      dataUrl: string,
      role: ScreenshotRole,
      explicitTargetUpdateId?: string | null,
    ) => {
      const validation = validateImageDataUrl(dataUrl);
      if (!validation.ok) {
        setToast(validation.error ?? 'Unsupported or oversized clipboard image.');
        return;
      }

      const roleName = role === 'reference' ? 'Reference' : 'Evidence';
      const targetId =
        explicitTargetUpdateId !== undefined
          ? explicitTargetUpdateId
          : activeTargetIdRef.current;

      if (targetId && session.updates.some((update) => update.id === targetId)) {
        const attachmentId = addScreenshot(targetId, dataUrl, role);
        if (attachmentId) {
          setToast(`${roleName} screenshot added to update.`);
        } else {
          setToast('Could not attach screenshot to update.');
        }
        return;
      }

      if (attachScreenshotToDraft(dataUrl, role)) {
        setToast(`${roleName} screenshot attached to draft.`);
      }
    },
    [addScreenshot, attachScreenshotToDraft, session.updates],
  );

  const handlePasteFromClipboardIpc = useCallback(
    async (role: ScreenshotRole, explicitTargetUpdateId?: string | null) => {
      const dataUrl = await window.quickUpdate.readClipboardImage();
      if (!dataUrl) {
        setToast('No image in clipboard.');
        return;
      }
      routeImageDataUrl(dataUrl, role, explicitTargetUpdateId);
    },
    [routeImageDataUrl],
  );

  // Native paste event listener: scoped to Capture workspace so pasting in the Prompt
  // editor never creates unintended screenshot attachments.
  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      if (activeViewRef.current !== 'capture') return;

      const image = findImageInClipboard(event.clipboardData);
      if (!image) {
        // Ordinary text paste inside inputs/textareas proceeds untouched.
        return;
      }

      event.preventDefault();
      readFileAsDataUrl(image).then((dataUrl) => {
        routeImageDataUrl(dataUrl, 'evidence');
      });
    };

    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [routeImageDataUrl]);

  // Scoped keyboard shortcuts: Ctrl+Shift+V and Ctrl+Enter only trigger in Capture workspace.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (previewItem) {
          event.preventDefault();
          setPreviewItem(null);
          return;
        }
        if (pendingRegenerateTemplate !== null) {
          event.preventDefault();
          setPendingRegenerateTemplate(null);
          return;
        }
        if (confirmingClear) {
          event.preventDefault();
          setConfirmingClear(false);
          return;
        }
      }

      if (activeViewRef.current !== 'capture') return;

      const isMod = event.ctrlKey || event.metaKey;

      // Ctrl+Shift+V -> Paste Reference Screenshot when an image is in the clipboard.
      if (isMod && event.shiftKey && (event.key === 'V' || event.key === 'v')) {
        window.quickUpdate.readClipboardImage().then((dataUrl) => {
          if (dataUrl) {
            routeImageDataUrl(dataUrl, 'reference');
          } else {
            setToast('No image in clipboard for Reference screenshot.');
          }
        });
        event.preventDefault();
        return;
      }

      // Ctrl+Enter -> Commit Quick Capture draft if valid.
      if (isMod && !event.shiftKey && event.key === 'Enter') {
        if (pendingUrlRef.current.trim().length > 0) {
          const added = handleAddDraftReferenceUrl(
            pendingUrlRef.current,
            pendingLabelRef.current,
          );
          if (!added.ok) {
            event.preventDefault();
            return;
          }
          setPendingUrlValue('');
          setPendingLabelValue('');
        }

        const current = draftRef.current;
        const candidate = createUpdate({
          note: current.note,
          evidenceScreenshots: current.evidenceScreenshots,
          referenceScreenshots: current.referenceScreenshots,
          referenceUrls: current.referenceUrls,
        });
        if (isValidUpdate(candidate)) {
          event.preventDefault();
          handleCommitDraft();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    confirmingClear,
    handleAddDraftReferenceUrl,
    handleCommitDraft,
    pendingRegenerateTemplate,
    previewItem,
    routeImageDataUrl,
  ]);

  // --- Preview modal helpers ---

  const openDraftPreview = useCallback(
    (shot: ScreenshotAttachment, badge: string) => {
      setPreviewItem({
        id: shot.id,
        role: shot.role,
        dataUrl: shot.dataUrl,
        label: badge,
        sourceTitle: 'New Update Draft',
        onToggleRole: () => handleToggleDraftScreenshotRole(shot.id),
        onRemove: () => handleRemoveDraftScreenshot(shot.id),
      });
    },
    [handleRemoveDraftScreenshot, handleToggleDraftScreenshotRole],
  );

  const openCardPreview = useCallback(
    (
      updateId: string,
      shot: ScreenshotAttachment,
      badge: string,
      sourceTitle: string,
    ) => {
      setPreviewItem({
        id: shot.id,
        role: shot.role,
        dataUrl: shot.dataUrl,
        label: badge,
        sourceTitle,
        onToggleRole: () => {
          setScreenshotRole(updateId, shot.id);
          setPreviewItem((prev) =>
            prev && prev.id === shot.id
              ? {
                  ...prev,
                  role: prev.role === 'evidence' ? 'reference' : 'evidence',
                }
              : prev,
          );
        },
        onRemove: () => removeScreenshot(updateId, shot.id),
      });
    },
    [removeScreenshot, setScreenshotRole],
  );

  const handleOpenExternalUrl = useCallback(async (url: string) => {
    const opened = await window.quickUpdate.openExternalUrl(url);
    if (!opened) {
      setToast('Could not open reference link.');
    }
  }, []);

  // --- Local Prompt Generation & Two-View Navigation workflow ---

  const selectedTemplate: PromptTemplate =
    session.selectedTemplate ?? DEFAULT_PROMPT_TEMPLATE;
  const generatedPrompt = session.generatedPrompt ?? '';

  const validCommittedUpdates = useMemo(
    () => session.updates.filter(isValidUpdate),
    [session.updates],
  );

  const hasPendingUrlInput = pendingUrlValue.trim().length > 0;
  const canGeneratePrompt =
    validCommittedUpdates.length > 0 || isDraftValid || hasPendingUrlInput;

  const { evidenceCount, referenceCount, referenceUrlCount } = useMemo(() => {
    let ev = 0;
    let ref = 0;
    let urls = 0;
    for (const update of validCommittedUpdates) {
      ev += update.evidenceScreenshots.length;
      ref += update.referenceScreenshots.length;
      urls += update.referenceUrls.filter((u) =>
        isValidReferenceUrl(u.url, u.label),
      ).length;
    }
    return {
      evidenceCount: ev,
      referenceCount: ref,
      referenceUrlCount: urls,
    };
  }, [validCommittedUpdates]);

  const isPromptStale = useMemo(() => {
    if (!generatedPrompt.trim()) return false;
    return isPromptSnapshotStale(
      session.updates,
      session.promptSnapshotHash,
      isDraftValid || hasPendingUrlInput,
    );
  }, [
    generatedPrompt,
    hasPendingUrlInput,
    isDraftValid,
    session.promptSnapshotHash,
    session.updates,
  ]);

  const manifestResolution = useMemo(
    () =>
      resolveManifestAttachments(
        session.updates,
        session.attachmentManifest ?? [],
      ),
    [session.attachmentManifest, session.updates],
  );

  /**
   * Validates any pending reference URL input and commits any valid pending draft.
   * Returns `{ ok: false }` if the user typed an invalid reference URL so generation
   * halts and shows validation feedback instead of silently discarding their input.
   */
  const commitPendingDraftBeforeGeneration = useCallback((): {
    ok: boolean;
    updates: Update[];
  } => {
    let draftUrls = draftRef.current.referenceUrls;
    const rawPendingUrl = pendingUrlRef.current.trim();

    if (rawPendingUrl.length > 0) {
      const validation = validateReferenceUrl(
        rawPendingUrl,
        pendingLabelRef.current,
      );
      if (!validation.ok || !validation.url) {
        const err = validation.error ?? 'Fix or clear the reference URL before generating.';
        setPendingUrlError(err);
        setToast(err);
        return { ok: false, updates: session.updates };
      }

      if (draftUrls.length >= MAX_REFERENCES_PER_UPDATE) {
        const err = 'Maximum reference URLs reached for this update.';
        setPendingUrlError(err);
        setToast(err);
        return { ok: false, updates: session.updates };
      }

      if (hasDuplicateReferenceUrl(draftUrls, validation.url)) {
        const err = 'This reference URL has already been added.';
        setPendingUrlError(err);
        setToast(err);
        return { ok: false, updates: session.updates };
      }

      const newLink: ReferenceLink = {
        id: crypto.randomUUID(),
        url: validation.url,
        ...(validation.label !== undefined ? { label: validation.label } : {}),
      };
      draftUrls = [...draftUrls, newLink];
      setPendingUrlValue('');
      setPendingLabelValue('');
      setPendingUrlError(null);
    }

    const currentDraft = draftRef.current;
    const draftCandidate = createUpdate({
      note: currentDraft.note,
      evidenceScreenshots: currentDraft.evidenceScreenshots,
      referenceScreenshots: currentDraft.referenceScreenshots,
      referenceUrls: draftUrls,
    });

    if (isValidUpdate(draftCandidate)) {
      const committed = addCapturedUpdate({
        note: currentDraft.note,
        evidenceScreenshots: currentDraft.evidenceScreenshots,
        referenceScreenshots: currentDraft.referenceScreenshots,
        referenceUrls: draftUrls,
      });
      if (committed) {
        setDraft(createEmptyDraft());
        setActiveTargetId(null);
        return { ok: true, updates: [...session.updates, committed] };
      }
    }

    return { ok: true, updates: session.updates };
  }, [addCapturedUpdate, session.updates]);

  const executePromptGeneration = useCallback(
    (targetTemplate: PromptTemplate, updatesOverride?: Update[]) => {
      let updatesToCompile = updatesOverride;
      if (!updatesToCompile) {
        const committedResult = commitPendingDraftBeforeGeneration();
        if (!committedResult.ok) return;
        updatesToCompile = committedResult.updates;
      }

      const result = generateLocalPrompt(updatesToCompile, targetTemplate);
      if (!result.ok) {
        setToast(result.error ?? 'Add a valid update first.');
        return;
      }

      saveGeneratedPromptSnapshot({
        prompt: result.prompt,
        template: result.template,
        snapshotHash: result.snapshotHash,
        manifest: result.manifest,
      });
      setPromptManuallyEdited(false);
      setActiveView('prompt');
      setToast(`Generated ${result.template.toUpperCase()} prompt locally.`);
    },
    [commitPendingDraftBeforeGeneration, saveGeneratedPromptSnapshot],
  );

  /**
   * Primary bottom CTA in Capture workspace: "Generate AI Prompt →"
   */
  const handlePrimaryGenerateCta = useCallback(() => {
    if (captureListRef.current) {
      savedCaptureScrollTopRef.current = captureListRef.current.scrollTop;
    }

    const committedResult = commitPendingDraftBeforeGeneration();
    if (!committedResult.ok) return;

    const latestUpdates = committedResult.updates;
    const staleNow = isPromptSnapshotStale(
      latestUpdates,
      session.promptSnapshotHash,
      false,
    );

    const action = resolvePromptWorkspaceEntryAction({
      existingPrompt: generatedPrompt,
      isStale: staleNow,
      isManuallyEdited: promptManuallyEdited,
    });

    if (action === 'keep-existing') {
      setActiveView('prompt');
      return;
    }

    if (action === 'confirm-overwrite') {
      setActiveView('prompt');
      setPendingRegenerateTemplate(selectedTemplate);
      return;
    }

    executePromptGeneration(selectedTemplate, latestUpdates);
  }, [
    commitPendingDraftBeforeGeneration,
    executePromptGeneration,
    generatedPrompt,
    promptManuallyEdited,
    selectedTemplate,
    session.promptSnapshotHash,
  ]);

  const handleRequestRegenerateInPromptView = useCallback(
    (templateOverride?: PromptTemplate) => {
      const targetTemplate = templateOverride ?? selectedTemplate;
      if (generatedPrompt.trim().length > 0 && promptManuallyEdited) {
        setPendingRegenerateTemplate(targetTemplate);
        return;
      }
      executePromptGeneration(targetTemplate);
    },
    [
      executePromptGeneration,
      generatedPrompt,
      promptManuallyEdited,
      selectedTemplate,
    ],
  );

  const handleTemplateChange = useCallback(
    (nextTemplate: PromptTemplate) => {
      setSelectedTemplate(nextTemplate);
      if (generatedPrompt.trim().length > 0 && canGeneratePrompt) {
        if (promptManuallyEdited) {
          setPendingRegenerateTemplate(nextTemplate);
        } else {
          executePromptGeneration(nextTemplate);
        }
      }
    },
    [
      canGeneratePrompt,
      executePromptGeneration,
      generatedPrompt,
      promptManuallyEdited,
      setSelectedTemplate,
    ],
  );

  const handlePromptTextChange = useCallback(
    (nextValue: string) => {
      setPromptManuallyEdited(true);
      setGeneratedPrompt(nextValue);
    },
    [setGeneratedPrompt],
  );

  const handleCopyPrompt = useCallback(async () => {
    if (!generatedPrompt.trim()) {
      setToast('Nothing to copy yet.');
      return;
    }
    if (isPromptStale || !manifestResolution.ok) {
      setToast('Prompt is outdated — click Regenerate Prompt first.');
      return;
    }
    const copied = await window.quickUpdate.writeClipboardText(generatedPrompt);
    setToast(copied ? 'Complete prompt copied.' : 'Could not copy prompt.');
  }, [generatedPrompt, isPromptStale, manifestResolution.ok]);

  const handleCopyIndividualScreenshot = useCallback(
    async (item: ResolvedManifestAttachment) => {
      if (isPromptStale || !manifestResolution.ok) {
        setToast('Prompt is outdated — click Regenerate Prompt first.');
        return;
      }

      const copied = await window.quickUpdate.writeClipboardImage(item.dataUrl);
      if (!copied) {
        setToast('Unable to copy screenshot.');
        return;
      }

      const rolePrefix = item.role === 'reference' ? 'Reference' : 'Evidence';
      setToast(`${rolePrefix} ${item.label} copied.`);
    },
    [isPromptStale, manifestResolution.ok],
  );

  const handleCopyContactSheetDataUrl = useCallback(
    async (
      role: ScreenshotRole,
      dataUrl: string,
      screenshotCount: number,
      batchIndex: number,
      totalBatches: number,
    ) => {
      if (isPromptStale || !manifestResolution.ok) {
        setToast('Prompt is outdated — click Regenerate Prompt first.');
        return;
      }

      const copied = await window.quickUpdate.writeClipboardImage(dataUrl);
      if (!copied) {
        setToast('Unable to copy screenshot.');
        return;
      }

      const rolePrefix = role === 'reference' ? 'Reference' : 'Evidence';
      const plural = screenshotCount === 1 ? 'screenshot' : 'screenshots';
      const batchPart =
        totalBatches > 1 ? ` (batch ${batchIndex}/${totalBatches})` : '';
      setToast(
        `${rolePrefix} sheet copied${batchPart} — ${screenshotCount} ${plural}.`,
      );
    },
    [isPromptStale, manifestResolution.ok],
  );

  const openManifestScreenshotPreview = useCallback(
    (item: ResolvedManifestAttachment) => {
      setPreviewItem({
        id: item.attachmentId,
        role: item.role,
        dataUrl: item.dataUrl,
        label: item.label,
        sourceTitle: `Update ${String(item.updateNumber).padStart(2, '0')}`,
      });
    },
    [],
  );

  const handleCopyLegacySummary = useCallback(async () => {
    if (!session.summary.trim()) {
      setToast('No legacy summary to copy.');
      return;
    }
    const copied = await window.quickUpdate.writeClipboardText(session.summary);
    setToast(copied ? 'Legacy summary copied.' : 'Could not copy legacy summary.');
  }, [session.summary]);

  const handleBackToUpdates = useCallback(() => {
    setActiveView('capture');
  }, []);

  const handleConfirmClear = useCallback(async () => {
    setConfirmingClear(false);
    setDraft(createEmptyDraft());
    setPendingUrlValue('');
    setPendingLabelValue('');
    setPendingUrlError(null);
    setActiveTargetId(null);
    setPromptManuallyEdited(false);
    setActiveView('capture');
    await clearSession();
    setToast('Session cleared.');
  }, [clearSession]);

  const hasAnySessionData =
    session.updates.length > 0 ||
    isDraftValid ||
    hasPendingUrlInput ||
    generatedPrompt.trim().length > 0 ||
    session.summary.trim().length > 0;

  const saveStatusText = useMemo(() => {
    if (saveStatus === 'error') {
      return `Save failed${saveError ? `: ${saveError}` : ''}`;
    }
    if (saveStatus === 'saving') {
      return 'Saving locally…';
    }
    if (session.updates.length === 0) {
      return 'Local-only storage · No updates captured yet';
    }
    const prefix = saveStatus === 'saved' ? 'Saved locally' : 'Local session';
    return `${prefix} · ${validCommittedUpdates.length} update${validCommittedUpdates.length === 1 ? '' : 's'} (${evidenceCount} Evid, ${referenceCount} Ref)`;
  }, [
    evidenceCount,
    referenceCount,
    saveError,
    saveStatus,
    session.updates.length,
    validCommittedUpdates.length,
  ]);

  return (
    <div className="app-shell" data-theme={currentTheme}>
      <TitleBar
        pinned={pinned}
        theme={currentTheme}
        onToggleTheme={handleToggleTheme}
        onTogglePin={handleTogglePin}
        onMinimize={() => window.quickUpdate.minimize()}
        onClose={() => window.quickUpdate.close()}
      />

      {activeView === 'capture' ? (
        <div className="capture-workspace" aria-label="Capture Workspace">
          <QuickCapture
            draft={draft}
            committedEvidenceCount={committedShotCounts.evidenceCount}
            committedReferenceCount={committedShotCounts.referenceCount}
            pendingUrlValue={pendingUrlValue}
            pendingLabelValue={pendingLabelValue}
            pendingUrlError={pendingUrlError}
            canSave={isDraftValid}
            onFocusCapture={() => setActiveTargetId(null)}
            onNoteChange={handleDraftNoteChange}
            onPendingUrlChange={setPendingUrlValue}
            onPendingLabelChange={setPendingLabelValue}
            onClearPendingUrlError={() => setPendingUrlError(null)}
            onPasteScreenshot={(role) => handlePasteFromClipboardIpc(role, null)}
            onToggleScreenshotRole={handleToggleDraftScreenshotRole}
            onRemoveScreenshot={handleRemoveDraftScreenshot}
            onPreviewScreenshot={openDraftPreview}
            onAddReferenceUrl={handleAddDraftReferenceUrl}
            onUpdateReferenceUrl={handleUpdateDraftReferenceUrl}
            onRemoveReferenceUrl={handleRemoveDraftReferenceUrl}
            onCommitUpdate={handleCommitDraft}
          />

          <main
            ref={captureListRef}
            className="workspace capture-workspace__list"
            onScroll={(event) => {
              savedCaptureScrollTopRef.current = event.currentTarget.scrollTop;
            }}
          >
            {session.updates.length === 0 ? (
              <EmptyState />
            ) : (
              <div className="update-list">
                {session.updates.map((update, index) => (
                  <UpdateCard
                    key={update.id}
                    update={update}
                    index={index}
                    attachmentLabelMap={attachmentLabelMap}
                    isActive={activeTargetId === update.id}
                    shouldFocus={update.id === focusUpdateId}
                    onSelect={() => setActiveTargetId(update.id)}
                    onFocusHandled={clearFocusRequest}
                    onNoteChange={(note) => setNote(update.id, note)}
                    onRemove={() => {
                      if (activeTargetId === update.id) setActiveTargetId(null);
                      removeUpdate(update.id);
                    }}
                    onPasteScreenshot={(role) =>
                      handlePasteFromClipboardIpc(role, update.id)
                    }
                    onToggleScreenshotRole={(attachmentId) =>
                      setScreenshotRole(update.id, attachmentId)
                    }
                    onRemoveScreenshot={(attachmentId) =>
                      removeScreenshot(update.id, attachmentId)
                    }
                    onPreviewScreenshot={(shot, badge, sourceTitle) =>
                      openCardPreview(update.id, shot, badge, sourceTitle)
                    }
                    onAddReferenceUrl={(url, label) =>
                      addReferenceUrl(update.id, url, label)
                    }
                    onUpdateReferenceUrl={(refId, url, label) =>
                      updateReferenceUrl(update.id, refId, url, label)
                    }
                    onRemoveReferenceUrl={(refId) =>
                      removeReferenceUrl(update.id, refId)
                    }
                    onOpenExternalUrl={handleOpenExternalUrl}
                  />
                ))}
              </div>
            )}
          </main>

          <footer className="workspace-footer">
            <div className="capture-footer__meta">
              <span
                className={`capture-footer__status${saveStatus === 'error' ? ' capture-footer__status--error' : ''}`}
                role="status"
                title={saveStatusText}
              >
                {saveStatusText}
              </span>
              <button
                type="button"
                className="mini-action mini-action--danger"
                onClick={() => setConfirmingClear(true)}
                disabled={!hasAnySessionData}
                title="Clear all captured updates, screenshots and prompts"
              >
                Clear All
              </button>
            </div>

            <button
              type="button"
              className="button button--primary capture-footer__cta"
              onClick={handlePrimaryGenerateCta}
              disabled={!canGeneratePrompt}
              title={
                canGeneratePrompt
                  ? 'Compile captured updates locally and open the AI Prompt workspace'
                  : 'Capture a note, screenshot or reference URL first'
              }
            >
              Generate AI Prompt →
            </button>
          </footer>
        </div>
      ) : (
        <SummaryPanel
          prompt={generatedPrompt}
          legacySummary={session.summary}
          selectedTemplate={selectedTemplate}
          canGenerate={canGeneratePrompt}
          isStale={isPromptStale}
          manifestMismatchError={
            manifestResolution.ok ? null : (manifestResolution.error ?? null)
          }
          updateCount={validCommittedUpdates.length}
          evidenceCount={evidenceCount}
          referenceCount={referenceCount}
          referenceUrlCount={referenceUrlCount}
          resolvedEvidence={manifestResolution.evidence}
          resolvedReference={manifestResolution.reference}
          onTemplateChange={handleTemplateChange}
          onChange={handlePromptTextChange}
          onGenerate={() => handleRequestRegenerateInPromptView()}
          onCopy={handleCopyPrompt}
          onCopyIndividualScreenshot={handleCopyIndividualScreenshot}
          onCopyContactSheetDataUrl={handleCopyContactSheetDataUrl}
          onContactSheetError={(msg) => setToast(msg)}
          onPreviewScreenshot={openManifestScreenshotPreview}
          onCopyLegacySummary={handleCopyLegacySummary}
          onBackToUpdates={handleBackToUpdates}
        />
      )}

      {previewItem && (
        <ScreenshotPreviewModal
          item={previewItem}
          onClose={() => setPreviewItem(null)}
        />
      )}

      {toast && <Toast message={toast} onDismiss={dismissToast} />}

      {pendingRegenerateTemplate !== null && (
        <ConfirmDialog
          message="Replace your manually edited prompt with a newly generated prompt?"
          confirmLabel="Regenerate"
          onConfirm={() => {
            const target = pendingRegenerateTemplate;
            setPendingRegenerateTemplate(null);
            executePromptGeneration(target);
          }}
          onCancel={() => setPendingRegenerateTemplate(null)}
        />
      )}

      {confirmingClear && (
        <ConfirmDialog
          message="Clear all updates, screenshots and the generated prompt?"
          confirmLabel="Clear All"
          onConfirm={handleConfirmClear}
          onCancel={() => setConfirmingClear(false)}
        />
      )}
    </div>
  );
};

export default App;
