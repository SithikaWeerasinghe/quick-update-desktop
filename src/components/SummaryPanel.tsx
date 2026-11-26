import { useEffect, useState } from 'react';
import type { PromptTemplate, ScreenshotRole } from '../types/session';
import { PROMPT_TEMPLATES } from '../utils/prompt-generator';
import {
  planContactSheetBatchesInBrowser,
  renderContactSheetBatchToDataUrl,
} from '../utils/screenshot-export';
import type {
  ContactSheetBatchLayout,
  ResolvedManifestAttachment,
} from '../utils/screenshot-export';

interface SummaryPanelProps {
  prompt: string;
  legacySummary: string;
  selectedTemplate: PromptTemplate;
  canGenerate: boolean;
  isStale: boolean;
  manifestMismatchError: string | null;
  updateCount: number;
  evidenceCount: number;
  referenceCount: number;
  referenceUrlCount: number;
  resolvedEvidence: readonly ResolvedManifestAttachment[];
  resolvedReference: readonly ResolvedManifestAttachment[];
  onTemplateChange: (template: PromptTemplate) => void;
  onChange: (value: string) => void;
  onGenerate: () => void;
  onCopy: () => void;
  onCopyIndividualScreenshot: (item: ResolvedManifestAttachment) => void;
  onCopyContactSheetDataUrl: (
    role: ScreenshotRole,
    dataUrl: string,
    screenshotCount: number,
    batchIndex: number,
    totalBatches: number,
  ) => void;
  onContactSheetError: (message: string) => void;
  onPreviewScreenshot: (item: ResolvedManifestAttachment) => void;
  onCopyLegacySummary: () => void;
  onBackToUpdates: () => void;
}

const SummaryPanel = ({
  prompt,
  legacySummary,
  selectedTemplate,
  canGenerate,
  isStale,
  manifestMismatchError,
  updateCount,
  evidenceCount,
  referenceCount,
  referenceUrlCount,
  resolvedEvidence,
  resolvedReference,
  onTemplateChange,
  onChange,
  onGenerate,
  onCopy,
  onCopyIndividualScreenshot,
  onCopyContactSheetDataUrl,
  onContactSheetError,
  onPreviewScreenshot,
  onCopyLegacySummary,
  onBackToUpdates,
}: SummaryPanelProps) => {
  const hasPrompt = prompt.trim().length > 0;
  const hasLegacySummary = legacySummary.trim().length > 0;
  const isExportLocked = !hasPrompt || isStale || Boolean(manifestMismatchError);

  const [evidenceLayouts, setEvidenceLayouts] = useState<ContactSheetBatchLayout[]>([]);
  const [referenceLayouts, setReferenceLayouts] = useState<ContactSheetBatchLayout[]>([]);
  const [copyingRole, setCopyingRole] = useState<string | null>(null);

  // Measure resolved attachments in the background so we know exact batch counts
  // when a group spans multiple contact-sheet batches.
  useEffect(() => {
    let cancelled = false;

    if (isExportLocked || resolvedEvidence.length === 0) {
      setEvidenceLayouts([]);
    } else {
      planContactSheetBatchesInBrowser('evidence', resolvedEvidence)
        .then(({ layouts }) => {
          if (!cancelled) setEvidenceLayouts(layouts);
        })
        .catch(() => {
          if (!cancelled) setEvidenceLayouts([]);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isExportLocked, resolvedEvidence]);

  useEffect(() => {
    let cancelled = false;

    if (isExportLocked || resolvedReference.length === 0) {
      setReferenceLayouts([]);
    } else {
      planContactSheetBatchesInBrowser('reference', resolvedReference)
        .then(({ layouts }) => {
          if (!cancelled) setReferenceLayouts(layouts);
        })
        .catch(() => {
          if (!cancelled) setReferenceLayouts([]);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isExportLocked, resolvedReference]);

  const handleCopyGroupBatch = async (
    role: ScreenshotRole,
    attachments: readonly ResolvedManifestAttachment[],
    targetBatchIndex = 1,
  ) => {
    if (isExportLocked || attachments.length === 0 || copyingRole !== null) return;

    const busyKey = `${role}-${targetBatchIndex}`;
    setCopyingRole(busyKey);
    try {
      const { layouts, imagesById } = await planContactSheetBatchesInBrowser(
        role,
        attachments,
      );
      const batchLayout = layouts.find(
        (layout) => layout.batchIndex === targetBatchIndex,
      );
      if (!batchLayout) {
        onContactSheetError('Unable to copy screenshot.');
        return;
      }

      const sheetDataUrl = renderContactSheetBatchToDataUrl(
        batchLayout,
        imagesById,
      );
      onCopyContactSheetDataUrl(
        role,
        sheetDataUrl,
        batchLayout.items.length,
        batchLayout.batchIndex,
        batchLayout.totalBatches,
      );
    } catch {
      onContactSheetError('Unable to copy screenshot.');
    } finally {
      setCopyingRole(null);
    }
  };

  const statusText = !canGenerate
    ? 'Empty session — return to Capture workspace to add an update'
    : !hasPrompt
      ? 'Ready to generate locally (no AI API required)'
      : manifestMismatchError
        ? manifestMismatchError
        : isStale
          ? 'Outdated — captured updates changed since generation. Regenerate to sync prompt & attachments.'
          : 'Up to date · Generated locally (100% offline, no AI API)';

  const generateButtonLabel = hasPrompt ? 'Regenerate Prompt' : 'Generate Prompt';

  const renderAttachmentGroup = (
    role: ScreenshotRole,
    items: readonly ResolvedManifestAttachment[],
    layouts: readonly ContactSheetBatchLayout[],
  ) => {
    const isReference = role === 'reference';
    const groupTitle = isReference
      ? `Reference Screenshots (${items.length})`
      : `Evidence Screenshots (${items.length})`;
    const groupCopyLabel = isReference
      ? 'Copy All References'
      : 'Copy All Evidence';
    const totalBatches = layouts.length;

    return (
      <div
        className={`attachment-group attachment-group--${role}`}
        aria-label={groupTitle}
      >
        <div className="attachment-group__header">
          <div className="attachment-group__title-wrap">
            <span
              className={`attachment-group__title attachment-group__title--${role}`}
            >
              {groupTitle}
            </span>
            {totalBatches > 1 && (
              <span className="attachment-group__batch-count">
                {totalBatches} batches
              </span>
            )}
          </div>

          {items.length > 0 && totalBatches <= 1 && (
            <button
              type="button"
              className="button button--compact"
              disabled={isExportLocked || copyingRole !== null}
              onClick={() => void handleCopyGroupBatch(role, items, 1)}
              title={
                isExportLocked
                  ? 'Regenerate the prompt first so attachment labels match'
                  : `Copy labeled ${isReference ? 'Reference' : 'Evidence'} contact sheet to clipboard`
              }
            >
              {copyingRole === `${role}-1` ? 'Copying…' : groupCopyLabel}
            </button>
          )}
        </div>

        {items.length > 0 && totalBatches > 1 && (
          <div className="attachment-group__batches" role="group" aria-label={`${groupTitle} batch actions`}>
            {layouts.map((batch) => {
              const firstLabel = batch.items[0]?.label ?? '';
              const lastLabel = batch.items[batch.items.length - 1]?.label ?? '';
              const range =
                batch.items.length === 1 ? firstLabel : `${firstLabel}–${lastLabel}`;
              const key = `${role}-${batch.batchIndex}`;
              return (
                <button
                  key={batch.batchIndex}
                  type="button"
                  className="button button--compact"
                  disabled={isExportLocked || copyingRole !== null}
                  onClick={() =>
                    void handleCopyGroupBatch(role, items, batch.batchIndex)
                  }
                  title={`Copy ${isReference ? 'Reference' : 'Evidence'} Sheet Batch ${batch.batchIndex} of ${totalBatches} (${range})`}
                >
                  {copyingRole === key
                    ? 'Copying…'
                    : `Copy Batch ${batch.batchIndex}/${totalBatches} (${range})`}
                </button>
              );
            })}
          </div>
        )}

        {items.length === 0 ? (
          <p className="attachment-group__empty">
            No {isReference ? 'reference' : 'evidence'} screenshots in this session.
          </p>
        ) : (
          <div className="attachment-group__grid">
            {items.map((item) => {
              const updateLabel = `U${String(item.updateNumber).padStart(2, '0')}`;
              return (
                <div
                  key={item.attachmentId}
                  className={`export-card export-card--${role}`}
                >
                  <button
                    type="button"
                    className="export-card__thumb"
                    onClick={() => onPreviewScreenshot(item)}
                    title={`Click to enlarge ${item.label} (Update ${String(item.updateNumber).padStart(2, '0')})`}
                  >
                    <img
                      className="export-card__img"
                      src={item.dataUrl}
                      alt={`${item.label} (${updateLabel})`}
                    />
                  </button>
                  <div className="export-card__meta">
                    <span className={`role-badge role-badge--${role}`}>
                      {item.label}
                    </span>
                    <span
                      className="export-card__update"
                      title={`Update ${String(item.updateNumber).padStart(2, '0')}`}
                    >
                      {updateLabel}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="mini-action export-card__copy"
                    disabled={isExportLocked}
                    onClick={() => onCopyIndividualScreenshot(item)}
                    title={
                      isExportLocked
                        ? 'Regenerate prompt first to enable copying'
                        : `Copy original ${item.label} screenshot to clipboard`
                    }
                    aria-label={`Copy Image ${item.label}`}
                  >
                    Copy Image
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="prompt-workspace" aria-label="Generated AI Prompt Workspace">
      <header className="prompt-workspace__topbar">
        <button
          type="button"
          className="button button--compact"
          onClick={onBackToUpdates}
          title="Return to captured updates"
        >
          ← Back to Updates
        </button>
        <h2 className="prompt-workspace__heading">Generated AI Prompt</h2>
      </header>

      <div className="prompt-workspace__body">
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
                onClick={() => onTemplateChange(tpl.id)}
                aria-pressed={active}
                title={tpl.description}
              >
                {tpl.label}
              </button>
            );
          })}
        </div>

        <div className="summary__counts" aria-label="Captured update and attachment counts">
          <span className="count-pill">Updates: {updateCount}</span>
          <span className="count-pill count-pill--evidence">
            Evidence: {evidenceCount}
          </span>
          <span className="count-pill count-pill--reference">
            Reference: {referenceCount}
          </span>
          <span className="count-pill">URLs: {referenceUrlCount}</span>
        </div>

        <div
          className={`prompt-status${(isStale || Boolean(manifestMismatchError)) && hasPrompt ? ' prompt-status--stale' : ''}`}
          role="status"
        >
          {statusText}
        </div>

        <textarea
          className="summary__input prompt-workspace__textarea"
          value={prompt}
          onChange={(event) => onChange(event.target.value)}
          placeholder={
            canGenerate
              ? 'Click "Generate Prompt" to compile your captured updates into a structured prompt, or write/edit directly here.'
              : 'Return to Capture workspace to add a note, screenshot or reference URL first.'
          }
          rows={9}
          aria-label="Editable AI prompt preview"
        />

        <section
          className="attachments-panel"
          aria-label="Screenshot attachments and clipboard actions"
        >
          <p className="attachments-panel__hint">
            The clipboard holds one item at a time — paste the current item into your AI assistant before copying the next.
          </p>

          {renderAttachmentGroup('evidence', resolvedEvidence, evidenceLayouts)}
          {renderAttachmentGroup('reference', resolvedReference, referenceLayouts)}
        </section>

        {hasLegacySummary && (
          <div className="legacy-summary-box">
            <div className="legacy-summary-box__header">
              <span className="legacy-summary-box__title">
                Saved Legacy Summary (Preserved)
              </span>
              <button
                type="button"
                className="mini-action"
                onClick={onCopyLegacySummary}
                title="Copy preserved legacy summary"
              >
                Copy Legacy Summary
              </button>
            </div>
            <pre className="legacy-summary-box__content">{legacySummary}</pre>
          </div>
        )}
      </div>

      <footer className="workspace-footer">
        <div className="prompt-workspace__actions">
          <button
            type="button"
            className="button"
            onClick={onGenerate}
            disabled={!canGenerate}
            title={
              canGenerate
                ? 'Recompile captured updates locally into the selected prompt template'
                : 'Add a valid update first'
            }
          >
            {generateButtonLabel}
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={onCopy}
            disabled={isExportLocked}
            title={
              !hasPrompt
                ? 'Generate or enter a prompt first'
                : isStale || manifestMismatchError
                  ? 'Prompt is outdated after session changes — click Regenerate Prompt before copying'
                  : 'Copy the complete prompt to the clipboard'
            }
          >
            Copy Complete Prompt
          </button>
        </div>
      </footer>
    </div>
  );
};

export default SummaryPanel;
