import { useEffect, useMemo, useRef, useState } from 'react';
import type { Ref } from 'react';
import type { PromptTemplate, ScreenshotRole } from '../types/session';
import Icon from './Icon';
import { PROMPT_TEMPLATES } from '../utils/prompt-generator';
import {
  isPromptExportLocked,
  planContactSheetBatchesInBrowser,
  renderContactSheetBatchToDataUrl,
} from '../utils/screenshot-export';
import type {
  ContactSheetBatchLayout,
  ResolvedManifestAttachment,
} from '../utils/screenshot-export';

interface SummaryPanelProps {
  copyPromptButtonRef: Ref<HTMLButtonElement>;
  prompt: string;
  legacySummary: string;
  selectedTemplate: PromptTemplate;
  canGenerate: boolean;
  isStale: boolean;
  manifestMismatchError: string | null;
  updateCount: number;
  screenshotCount: number;
  saveWarning: string | null;
  referenceUrlCount: number;
  resolvedEvidence: readonly ResolvedManifestAttachment[];
  resolvedReference: readonly ResolvedManifestAttachment[];
  onTemplateChange: (template: PromptTemplate) => void;
  onChange: (value: string) => void;
  onGenerate: () => void;
  onNotify: (message: string) => void;
  onPreviewScreenshot: (item: ResolvedManifestAttachment) => void;
  onBackToUpdates: () => void;
}

const SummaryPanel = ({
  copyPromptButtonRef,
  prompt,
  legacySummary,
  selectedTemplate,
  canGenerate,
  isStale,
  manifestMismatchError,
  updateCount,
  screenshotCount,
  saveWarning,
  referenceUrlCount,
  resolvedEvidence,
  resolvedReference,
  onTemplateChange,
  onChange,
  onGenerate,
  onNotify,
  onPreviewScreenshot,
  onBackToUpdates,
}: SummaryPanelProps) => {
  const hasPrompt = prompt.trim().length > 0;
  const hasLegacySummary = legacySummary.trim().length > 0;
  const isExportLocked = isPromptExportLocked(prompt, isStale, manifestMismatchError);

  const attachments = useMemo(
    () => [...resolvedEvidence, ...resolvedReference].sort((a, b) => a.updateNumber - b.updateNumber),
    [resolvedEvidence, resolvedReference],
  );
  const exportState = useRef({ isExportLocked, attachments });
  exportState.current = { isExportLocked, attachments };

  const clipboardLock = useRef(false);
  const screenshotCopyButton = useRef<HTMLButtonElement>(null);
  const firstBatchButton = useRef<HTMLButtonElement>(null);
  const [isCopying, setIsCopying] = useState(false);
  const [batchMenu, setBatchMenu] = useState<{
    items: readonly ResolvedManifestAttachment[];
    layouts: ContactSheetBatchLayout[];
  } | null>(null);
  const visibleBatchMenu = !isExportLocked && batchMenu &&
    batchMenu.items === attachments ? batchMenu : null;
  const copyDisabled = isExportLocked || isCopying;

  useEffect(() => {
    if (visibleBatchMenu) firstBatchButton.current?.focus();
  }, [visibleBatchMenu]);

  const closeBatchMenu = () => {
    setBatchMenu(null);
    screenshotCopyButton.current?.focus();
  };

  const ensureCurrentExport = () => {
    if (exportState.current.isExportLocked || exportState.current.attachments !== attachments) {
      throw new Error('The prompt or attachments changed. Regenerate the prompt before copying.');
    }
  };

  const runCopy = async (operation: () => Promise<void>) => {
    if (clipboardLock.current) return;
    clipboardLock.current = true;
    setIsCopying(true);
    try {
      await operation();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'Clipboard operation failed.');
    } finally {
      clipboardLock.current = false;
      setIsCopying(false);
    }
  };

  const writeImage = async (dataUrl: string) => {
    ensureCurrentExport();
    const result = await window.quickUpdate.writeClipboardImage(dataUrl).catch(() => {
      throw new Error('Could not reach the Electron clipboard.');
    });
    if (result.ok === false) throw new Error(`Clipboard copy failed. ${result.error}`);
  };

  const copySheet = async (
    layout: ContactSheetBatchLayout,
    items: readonly ResolvedManifestAttachment[],
  ) => {
    let dataUrl: string;
    try {
      dataUrl = await renderContactSheetBatchToDataUrl(layout, items);
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown canvas error.';
      throw new Error(`Contact sheet rendering failed. ${reason}`);
    }
    await writeImage(dataUrl);
    const batch = layout.totalBatches > 1 ? `Batch ${layout.batchIndex}/${layout.totalBatches}` : 'Contact sheet';
    onNotify(`${batch} copied (${layout.items.length} ${layout.items.length === 1 ? 'screenshot' : 'screenshots'}).`);
  };

  const copyAllScreenshots = () => {
    if (copyDisabled || attachments.length === 0) return;
    if (visibleBatchMenu) {
      closeBatchMenu();
      return;
    }

    setBatchMenu(null);
    void runCopy(async () => {
      const layouts = await planContactSheetBatchesInBrowser('all', attachments).catch((error: unknown) => {
        const reason = error instanceof Error ? error.message : 'Unknown image error.';
        throw new Error(`Could not prepare contact sheets. ${reason}`);
      });
      ensureCurrentExport();
      if (layouts.length === 1) {
        await copySheet(layouts[0], attachments);
      } else {
        setBatchMenu({ items: attachments, layouts });
      }
    });
  };

  const copyText = (value: string, legacy = false) => {
    if (!value.trim() || (!legacy && copyDisabled)) return;
    void runCopy(async () => {
      if (!legacy) ensureCurrentExport();
      const subject = legacy ? 'Legacy summary' : 'Complete prompt';
      const copied = await window.quickUpdate.writeClipboardText(value).catch(() => false);
      if (!copied) throw new Error(`Could not copy ${subject.toLowerCase()} to the clipboard.`);
      onNotify(`${subject} copied.`);
    });
  };

  const promptWarning = hasPrompt
    ? manifestMismatchError ?? (isStale ? 'Captured updates changed. Regenerate the prompt before copying.' : null)
    : null;
  const generateButtonLabel = hasPrompt ? 'Regenerate Prompt' : 'Generate Prompt';
  const counts = [
    `${updateCount} ${updateCount === 1 ? 'update' : 'updates'}`,
    `${screenshotCount} ${screenshotCount === 1 ? 'screenshot' : 'screenshots'}`,
    `${referenceUrlCount} ${referenceUrlCount === 1 ? 'URL' : 'URLs'}`,
  ].join(' · ');

  const renderAttachmentGroup = (role: ScreenshotRole, items: readonly ResolvedManifestAttachment[]) => {
    if (items.length === 0) return null;
    const heading = role === 'reference' ? 'References' : 'Evidence';

    return (
      <section className="attachment-group" aria-label={heading}>
        <h3 className="attachment-group__title">
          <span className={`role-dot role-dot--${role}`} aria-hidden="true" />
          {heading}
        </h3>
        <div className="attachment-group__grid">
          {items.map((item) => {
            const updateNumber = String(item.updateNumber).padStart(2, '0');
            return (
              <button
                key={item.attachmentId}
                type="button"
                className="export-card"
                onClick={() => onPreviewScreenshot(item)}
                title={`Preview ${item.label} · Update ${updateNumber}`}
                aria-label={`Preview ${item.label} from Update ${updateNumber}`}
              >
                <span className="export-card__thumb">
                  <img className="export-card__img" src={item.dataUrl} loading="lazy" alt="" />
                </span>
                <span className="export-card__meta">
                  <span className={`text-${role}`}>{item.label}</span>
                  <span className="export-card__update">U{updateNumber}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="prompt-workspace" aria-labelledby="prompt-heading">
      <header className="prompt-workspace__header">
        <button
          type="button"
          className="button button--compact button--quiet prompt-workspace__back"
          disabled={isCopying}
          onClick={onBackToUpdates}
          title="Back to Updates"
        >
          <Icon name="arrowLeft" /> Back to Updates
        </button>
        <div className="prompt-workspace__intro">
          <div>
            <h1 id="prompt-heading">Your prompt</h1>
            <p className="summary__counts">{counts}</p>
          </div>
          <button
            type="button"
            className="icon-button prompt-workspace__regenerate"
            onClick={onGenerate}
            disabled={!canGenerate || isCopying}
            title={generateButtonLabel}
            aria-label={generateButtonLabel}
          >
            <Icon name="refresh" />
          </button>
        </div>
      </header>

      <main className="prompt-workspace__body">
        <div
          className="template-selector"
          role="group"
          aria-label="Prompt template selector"
        >
          {PROMPT_TEMPLATES.map((tpl) => {
            const active = selectedTemplate === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                className={`template-tab${active ? ' is-active' : ''}`}
                disabled={isCopying}
                onClick={() => onTemplateChange(tpl.id)}
                aria-pressed={active}
                title={tpl.description}
              >
                {tpl.label}
              </button>
            );
          })}
        </div>

        {promptWarning && <p className="workspace-warning prompt-status--stale" role="status">{promptWarning}</p>}
        {saveWarning && <p className="workspace-warning workspace-warning--error" role="status">{saveWarning}</p>}

        <textarea
          className="summary__input prompt-workspace__textarea"
          value={prompt}
          readOnly={isCopying}
          onChange={(event) => onChange(event.target.value)}
          placeholder={
            canGenerate
              ? 'Generate or edit a prompt here. Ctrl+Shift+C copies the complete prompt.'
              : 'Return to Capture workspace to add a note, screenshot or reference URL first.'
          }
          rows={9}
          aria-label="Editable AI prompt preview"
        />

        {attachments.length > 0 && (
          <section
            className={`attachments-panel${resolvedEvidence.length > 0 && resolvedReference.length > 0 ? ' attachments-panel--mixed' : ''}`}
            aria-label="Screenshot attachments"
          >
            {renderAttachmentGroup('evidence', resolvedEvidence)}
            {renderAttachmentGroup('reference', resolvedReference)}
          </section>
        )}

        {hasLegacySummary && (
          <div className="legacy-summary-box">
            <div className="legacy-summary-box__header">
              <span className="legacy-summary-box__title">
                Saved Legacy Summary (Preserved)
              </span>
              <button
                type="button"
                className="mini-action"
                disabled={isCopying}
                onClick={() => copyText(legacySummary, true)}
                title="Copy preserved legacy summary"
              >
                Copy Legacy Summary
              </button>
            </div>
            <pre className="legacy-summary-box__content">{legacySummary}</pre>
          </div>
        )}
      </main>

      {visibleBatchMenu && (
        <div className="prompt-workspace__batch-anchor">
          <section className="prompt-workspace__batches" id="screenshot-copy-batches" aria-label="Screenshot batches">
            <div className="prompt-workspace__batch-heading">
              <strong>Screenshot batches ({visibleBatchMenu.layouts.length})</strong>
              <button type="button" className="icon-button" onClick={closeBatchMenu} aria-label="Close batches" title="Close batches">
                <Icon name="close" />
              </button>
            </div>
            <p className="prompt-workspace__batch-hint" role="status">Paste each batch before copying the next.</p>
            <div className="attachment-group__batches">
              {visibleBatchMenu.layouts.map((layout, index) => (
                <button
                  key={layout.batchIndex}
                  ref={index === 0 ? firstBatchButton : undefined}
                  type="button"
                  className="button button--compact"
                  disabled={copyDisabled}
                  onClick={() => void runCopy(() => copySheet(layout, visibleBatchMenu.items))}
                >
                  Copy Batch {layout.batchIndex}/{layout.totalBatches} ({layout.items.map(({ label }) => label).join(', ')})
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      <footer className="workspace-footer prompt-workspace__footer" aria-busy={isCopying}>
        <button
          ref={copyPromptButtonRef}
          type="button"
          className="button button--primary"
          onClick={() => copyText(prompt)}
          disabled={copyDisabled}
          title="Copy Complete Prompt (Ctrl+Shift+C)"
          aria-keyshortcuts="Control+Shift+C"
        >
          <Icon name="copy" /> Copy Complete Prompt
        </button>
        <button
          ref={screenshotCopyButton}
          type="button"
          className="button"
          disabled={copyDisabled || attachments.length === 0}
          aria-expanded={Boolean(visibleBatchMenu)}
          aria-controls={visibleBatchMenu ? 'screenshot-copy-batches' : undefined}
          onClick={copyAllScreenshots}
        >
          <Icon name="images" /> Copy All Screenshots ({attachments.length})
        </button>
      </footer>
    </div>
  );
};

export default SummaryPanel;
