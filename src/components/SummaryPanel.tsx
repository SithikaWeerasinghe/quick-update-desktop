import type {
  PromptAttachmentManifestEntry,
  PromptTemplate,
} from '../types/session';
import { PROMPT_TEMPLATES } from '../utils/prompt-generator';

interface SummaryPanelProps {
  prompt: string;
  legacySummary: string;
  selectedTemplate: PromptTemplate;
  canGenerate: boolean;
  isStale: boolean;
  updateCount: number;
  evidenceCount: number;
  referenceCount: number;
  referenceUrlCount: number;
  attachmentManifest: readonly PromptAttachmentManifestEntry[];
  onTemplateChange: (template: PromptTemplate) => void;
  onChange: (value: string) => void;
  onGenerate: () => void;
  onCopy: () => void;
  onCopyLegacySummary: () => void;
  onBackToUpdates: () => void;
}

const SummaryPanel = ({
  prompt,
  legacySummary,
  selectedTemplate,
  canGenerate,
  isStale,
  updateCount,
  evidenceCount,
  referenceCount,
  referenceUrlCount,
  attachmentManifest,
  onTemplateChange,
  onChange,
  onGenerate,
  onCopy,
  onCopyLegacySummary,
  onBackToUpdates,
}: SummaryPanelProps) => {
  const hasPrompt = prompt.trim().length > 0;
  const hasLegacySummary = legacySummary.trim().length > 0;

  const statusText = !canGenerate
    ? 'Empty session — return to Capture workspace to add an update'
    : !hasPrompt
      ? 'Ready to generate locally (no AI API required)'
      : isStale
        ? 'Outdated — captured updates changed since generation. Regenerate to sync prompt & attachments.'
        : 'Up to date · Generated locally (100% offline, no AI API)';

  const generateButtonLabel = hasPrompt ? 'Regenerate Prompt' : 'Generate Prompt';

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
          className={`prompt-status${isStale && hasPrompt ? ' prompt-status--stale' : ''}`}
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
          rows={11}
          aria-label="Editable AI prompt preview"
        />

        <div className="manifest-strip" aria-label="Screenshot attachment manifest">
          <div className="manifest-strip__header">
            <span className="manifest-strip__title">
              Attachment Manifest ({attachmentManifest.length})
            </span>
          </div>
          {attachmentManifest.length === 0 ? (
            <p className="manifest-strip__empty">
              No screenshots mapped in this prompt snapshot.
            </p>
          ) : (
            <div className="manifest-strip__badges">
              {attachmentManifest.map((entry) => (
                <span
                  key={entry.attachmentId}
                  className={`role-badge role-badge--${entry.role}`}
                  title={`${entry.label} (${entry.role}) → Update ${String(entry.updateNumber).padStart(2, '0')}`}
                >
                  {entry.label} → U{String(entry.updateNumber).padStart(2, '0')}
                </span>
              ))}
            </div>
          )}
        </div>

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
            disabled={!hasPrompt || isStale}
            title={
              !hasPrompt
                ? 'Generate or enter a prompt first'
                : isStale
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
