import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from './components/Icon';
import TitleBar from './components/TitleBar';
import QuickCapture from './components/QuickCapture';
import type { QuickCaptureDraft, QuickCaptureHandle } from './components/QuickCapture';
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
import { getWorkspaceShortcut } from './utils/workspace-shortcuts';
import { findImageInClipboard, readFileAsDataUrl } from './utils/clipboard';
import {
  buildPromptSnapshot,
  DEFAULT_PROMPT_TEMPLATE,
  generateLocalPrompt,
  isPromptSnapshotStale,
  resolvePromptWorkspaceEntryAction,
} from './utils/prompt-generator';
import {
  matchesAttachmentManifest,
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

const prepareDraftReferenceLink = (
  links: readonly ReferenceLink[],
  rawUrl: string,
  rawLabel?: string,
): { ok: true; link: ReferenceLink } | { ok: false; error: string } => {
  const validation = validateReferenceUrl(rawUrl, rawLabel);
  if (!validation.ok || !validation.url) {
    return { ok: false, error: validation.error ?? 'Invalid reference URL.' };
  }
  if (links.length >= MAX_REFERENCES_PER_UPDATE) {
    return { ok: false, error: 'Maximum reference URLs reached for this update.' };
  }
  if (hasDuplicateReferenceUrl(links, validation.url)) {
    return { ok: false, error: 'This reference URL has already been added.' };
  }
  return {
    ok: true,
    link: {
      id: crypto.randomUUID(),
      url: validation.url,
      ...(validation.label !== undefined ? { label: validation.label } : {}),
    },
  };
};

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

  const quickCaptureRef = useRef<QuickCaptureHandle>(null);
  const copyPromptButtonRef = useRef<HTMLButtonElement>(null);
  const captureListRef = useRef<HTMLDivElement>(null);
  const savedCaptureScrollTopRef = useRef(0);
  const draftClosingCommittedRef = useRef(false);

  const isModalOpen = Boolean(previewItem || confirmingClear || pendingRegenerateTemplate !== null);
  const captureInputEnabled = activeView === 'capture' && !isModalOpen;
  const captureInputEnabledRef = useRef(captureInputEnabled);
  captureInputEnabledRef.current = captureInputEnabled;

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
      const prepared = prepareDraftReferenceLink(draftRef.current.referenceUrls, rawUrl, rawLabel);
      if (prepared.ok === false) {
        setPendingUrlError(prepared.error);
        return prepared;
      }
      const { link } = prepared;

      setDraft((prev) => {
        if (hasDuplicateReferenceUrl(prev.referenceUrls, link.url)) return prev;
        return {
          ...prev,
          referenceUrls: [...prev.referenceUrls, link],
        };
      });
      setPendingUrlError(null);

      return prepared;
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
      if (!captureInputEnabledRef.current) return;
      const targetId = explicitTargetUpdateId === undefined
        ? activeTargetIdRef.current
        : explicitTargetUpdateId;

      try {
        const dataUrl = await window.quickUpdate.readClipboardImage();
        if (!captureInputEnabledRef.current) return;
        if (dataUrl) {
          routeImageDataUrl(dataUrl, role, targetId);
        } else {
          setToast('No image in clipboard.');
        }
      } catch {
        setToast('Could not read the clipboard image.');
      }
    },
    [routeImageDataUrl],
  );

  // Leave ordinary text paste to the focused input. Image paste goes to Capture.
  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      if (!captureInputEnabledRef.current || event.defaultPrevented || !document.hasFocus()) return;
      const image = findImageInClipboard(event.clipboardData);
      if (!image) return;

      event.preventDefault();
      const targetId = activeTargetIdRef.current;
      void readFileAsDataUrl(image).then((dataUrl) => {
        if (captureInputEnabledRef.current) routeImageDataUrl(dataUrl, 'evidence', targetId);
      }).catch((error: unknown) => {
        setToast(error instanceof Error ? error.message : 'Could not read the pasted image.');
      });
    };

    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [routeImageDataUrl]);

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
        buildPromptSnapshot(session.updates).manifest,
      ),
    [session.attachmentManifest, session.updates],
  );

  const commitCaptureDraft = useCallback((): { ok: true; update: Update | null } | { ok: false } => {
    const current = draftRef.current;
    let referenceUrls = current.referenceUrls;
    if (pendingUrlRef.current.trim()) {
      const prepared = prepareDraftReferenceLink(referenceUrls, pendingUrlRef.current, pendingLabelRef.current);
      if (prepared.ok === false) {
        setPendingUrlError(prepared.error);
        quickCaptureRef.current?.focusReferenceUrl();
        return { ok: false };
      }
      referenceUrls = [...referenceUrls, prepared.link];
    }

    const update = addCapturedUpdate({ ...current, referenceUrls });
    if (update) {
      const emptyDraft = createEmptyDraft();
      // Clear the source synchronously so another command cannot commit it again.
      draftRef.current = emptyDraft;
      pendingUrlRef.current = '';
      pendingLabelRef.current = '';
      activeTargetIdRef.current = null;
      setDraft(emptyDraft);
      setPendingUrlValue('');
      setPendingLabelValue('');
      setPendingUrlError(null);
      setActiveTargetId(null);
    }
    return { ok: true, update };
  }, [addCapturedUpdate]);

  const handleCommitDraft = useCallback(() => {
    const result = commitCaptureDraft();
    if (result.ok && result.update) {
      quickCaptureRef.current?.focusNote();
      setToast('Update added.');
    }
  }, [commitCaptureDraft]);

  const executePromptGeneration = useCallback(
    (targetTemplate: PromptTemplate, updatesOverride?: Update[]) => {
      let updatesToCompile = updatesOverride;
      if (!updatesToCompile) {
        const result = commitCaptureDraft();
        if (result.ok === false) return;
        updatesToCompile = result.update ? [...session.updates, result.update] : session.updates;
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
    },
    [commitCaptureDraft, saveGeneratedPromptSnapshot, session.updates],
  );

  /**
   * Primary bottom CTA in Capture workspace: "Generate AI Prompt →"
   */
  const handlePrimaryGenerateCta = useCallback(() => {
    if (captureListRef.current) {
      savedCaptureScrollTopRef.current = captureListRef.current.scrollTop;
    }

    const result = commitCaptureDraft();
    if (result.ok === false) return;

    const latestUpdates = result.update ? [...session.updates, result.update] : session.updates;
    const staleNow = isPromptSnapshotStale(
      latestUpdates,
      session.promptSnapshotHash,
      false,
    );

    const action = resolvePromptWorkspaceEntryAction({
      existingPrompt: generatedPrompt,
      isStale: staleNow || !matchesAttachmentManifest(
        session.attachmentManifest ?? [],
        buildPromptSnapshot(latestUpdates).manifest,
      ),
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
    commitCaptureDraft,
    executePromptGeneration,
    generatedPrompt,
    promptManuallyEdited,
    selectedTemplate,
    session.attachmentManifest,
    session.promptSnapshotHash,
    session.updates,
  ]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !document.hasFocus()) return;

      if (isModalOpen) {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        if (event.repeat) return;
        if (previewItem) setPreviewItem(null);
        else if (pendingRegenerateTemplate !== null) setPendingRegenerateTemplate(null);
        else setConfirmingClear(false);
        return;
      }

      const shortcut = getWorkspaceShortcut(event, activeView);
      if (!shortcut) return;
      event.preventDefault();
      if (event.repeat) return;

      switch (shortcut) {
        case 'add-update':
          if (isDraftValid || hasPendingUrlInput) handleCommitDraft();
          break;
        case 'open-reference-url':
          quickCaptureRef.current?.focusReferenceUrl();
          break;
        case 'generate-prompt':
          if (canGeneratePrompt) handlePrimaryGenerateCta();
          break;
        case 'copy-prompt':
          copyPromptButtonRef.current?.click();
          break;
        case 'paste-reference':
          void handlePasteFromClipboardIpc('reference');
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeView,
    canGeneratePrompt,
    handleCommitDraft,
    handlePasteFromClipboardIpc,
    handlePrimaryGenerateCta,
    hasPendingUrlInput,
    isDraftValid,
    isModalOpen,
    pendingRegenerateTemplate,
    previewItem,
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
    return saveStatus === 'saved' ? 'Saved locally' : 'Local session';
  }, [saveError, saveStatus]);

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
            ref={quickCaptureRef}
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
            aria-labelledby="captured-updates-heading"
            onScroll={(event) => {
              savedCaptureScrollTopRef.current = event.currentTarget.scrollTop;
            }}
          >
            <div className="capture-workspace__list-heading">
              <h2 id="captured-updates-heading">Updates</h2>
              <span aria-label={`${session.updates.length} captured updates`}>{session.updates.length}</span>
            </div>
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
              aria-keyshortcuts="Control+G"
              title={
                canGeneratePrompt
                  ? 'Generate AI Prompt and open the Prompt Workspace (Ctrl+G)'
                  : 'Capture a note, screenshot or reference URL first (Ctrl+G)'
              }
            >
              Generate Prompt <Icon name="arrowRight" />
            </button>
          </footer>
        </div>
      ) : (
        <SummaryPanel
          copyPromptButtonRef={copyPromptButtonRef}
          prompt={generatedPrompt}
          legacySummary={session.summary}
          selectedTemplate={selectedTemplate}
          canGenerate={canGeneratePrompt}
          isStale={isPromptStale}
          manifestMismatchError={
            manifestResolution.ok ? null : (manifestResolution.error ?? null)
          }
          updateCount={validCommittedUpdates.length}
          screenshotCount={evidenceCount + referenceCount}
          saveWarning={saveStatus === 'error' ? saveStatusText : null}
          referenceUrlCount={referenceUrlCount}
          resolvedEvidence={manifestResolution.evidence}
          resolvedReference={manifestResolution.reference}
          onTemplateChange={handleTemplateChange}
          onChange={handlePromptTextChange}
          onGenerate={() => handleRequestRegenerateInPromptView()}
          onNotify={setToast}
          onPreviewScreenshot={openManifestScreenshotPreview}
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
