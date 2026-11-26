import { useEffect, useRef, useState } from 'react';
import type { ReferenceLink, ScreenshotAttachment, ScreenshotRole } from '../types/session';
import { formatDraftAttachmentLabel } from '../utils/update-model';

export interface QuickCaptureDraft {
  note: string;
  evidenceScreenshots: ScreenshotAttachment[];
  referenceScreenshots: ScreenshotAttachment[];
  referenceUrls: ReferenceLink[];
}

interface QuickCaptureProps {
  draft: QuickCaptureDraft;
  committedEvidenceCount: number;
  committedReferenceCount: number;
  pendingUrlValue: string;
  pendingLabelValue: string;
  pendingUrlError: string | null;
  canSave: boolean;
  onFocusCapture: () => void;
  onNoteChange: (note: string) => void;
  onPendingUrlChange: (url: string) => void;
  onPendingLabelChange: (label: string) => void;
  onClearPendingUrlError: () => void;
  onPasteScreenshot: (role: ScreenshotRole) => void;
  onToggleScreenshotRole: (attachmentId: string) => void;
  onRemoveScreenshot: (attachmentId: string) => void;
  onPreviewScreenshot: (attachment: ScreenshotAttachment, label: string) => void;
  onAddReferenceUrl: (url: string, label?: string) => { ok: boolean; error?: string };
  onUpdateReferenceUrl: (
    id: string,
    url: string,
    label?: string,
  ) => { ok: boolean; error?: string };
  onRemoveReferenceUrl: (id: string) => void;
  onCommitUpdate: () => void;
}

const QuickCapture = ({
  draft,
  committedEvidenceCount,
  committedReferenceCount,
  pendingUrlValue,
  pendingLabelValue,
  pendingUrlError,
  canSave,
  onFocusCapture,
  onNoteChange,
  onPendingUrlChange,
  onPendingLabelChange,
  onClearPendingUrlError,
  onPasteScreenshot,
  onToggleScreenshotRole,
  onRemoveScreenshot,
  onPreviewScreenshot,
  onAddReferenceUrl,
  onUpdateReferenceUrl,
  onRemoveReferenceUrl,
  onCommitUpdate,
}: QuickCaptureProps) => {
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);

  const [showUrlForm, setShowUrlForm] = useState(false);

  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [editUrlValue, setEditUrlValue] = useState('');
  const [editLabelValue, setEditLabelValue] = useState('');
  const [editUrlError, setEditUrlError] = useState<string | null>(null);

  useEffect(() => {
    const field = noteRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, 100)}px`;
  }, [draft.note]);

  // If parent validation flags an error on a pending URL (for example when the user
  // clicks "Generate AI Prompt →" with an invalid pending URL), ensure the URL form is visible.
  useEffect(() => {
    if (pendingUrlError) {
      setShowUrlForm(true);
      window.setTimeout(() => urlInputRef.current?.focus(), 0);
    }
  }, [pendingUrlError]);

  const handleToggleUrlForm = () => {
    setShowUrlForm((prev) => {
      const next = !prev;
      if (next) {
        window.setTimeout(() => urlInputRef.current?.focus(), 0);
      } else {
        onClearPendingUrlError();
      }
      return next;
    });
  };

  const handleSubmitNewUrl = () => {
    const result = onAddReferenceUrl(pendingUrlValue, pendingLabelValue);
    if (!result.ok) {
      return;
    }

    onPendingUrlChange('');
    onPendingLabelChange('');
    onClearPendingUrlError();
    urlInputRef.current?.focus();
  };

  const handleStartEditLink = (link: ReferenceLink) => {
    setEditingLinkId(link.id);
    setEditUrlValue(link.url);
    setEditLabelValue(link.label ?? '');
    setEditUrlError(null);
  };

  const handleSaveEditLink = (id: string) => {
    const result = onUpdateReferenceUrl(id, editUrlValue, editLabelValue);
    if (!result.ok) {
      setEditUrlError(result.error ?? 'Invalid reference URL.');
      return;
    }

    setEditingLinkId(null);
    setEditUrlError(null);
  };

  const handleCommit = () => {
    // If the user typed a URL into the open URL input and clicked Add Update directly,
    // validate and include it rather than silently discarding unsaved input.
    if (pendingUrlValue.trim().length > 0) {
      const urlResult = onAddReferenceUrl(pendingUrlValue, pendingLabelValue);
      if (!urlResult.ok) {
        setShowUrlForm(true);
        return;
      }
      onPendingUrlChange('');
      onPendingLabelChange('');
      onClearPendingUrlError();
    }

    onCommitUpdate();
  };

  const hasAttachments =
    draft.evidenceScreenshots.length > 0 ||
    draft.referenceScreenshots.length > 0 ||
    draft.referenceUrls.length > 0;

  const canCommitNow = canSave || pendingUrlValue.trim().length > 0;

  return (
    <section
      className="quick-capture"
      aria-label="Quick capture composer"
      onFocusCapture={onFocusCapture}
      onClick={onFocusCapture}
    >
      <textarea
        ref={noteRef}
        className="note-input quick-capture__note"
        value={draft.note}
        onChange={(event) => onNoteChange(event.target.value)}
        placeholder="Quick note, requirement or bug… (Ctrl+Enter to add update)"
        rows={2}
      />

      <div className="quick-capture__toolbar">
        <div className="quick-capture__tools">
          <button
            type="button"
            className="button button--compact"
            onClick={() => onPasteScreenshot('evidence')}
            title="Paste Evidence screenshot from clipboard (Ctrl+V)"
          >
            <span className="role-dot role-dot--evidence" aria-hidden="true" />
            + Evidence
          </button>
          <button
            type="button"
            className="button button--compact"
            onClick={() => onPasteScreenshot('reference')}
            title="Paste Reference screenshot from clipboard (Ctrl+Shift+V)"
          >
            <span className="role-dot role-dot--reference" aria-hidden="true" />
            + Reference
          </button>
          <button
            type="button"
            className={`button button--compact${showUrlForm ? ' is-active' : ''}`}
            onClick={handleToggleUrlForm}
            aria-expanded={showUrlForm}
            title="Add a reference website URL"
          >
            + URL
          </button>
        </div>

        <button
          type="button"
          className="button button--primary button--compact"
          onClick={handleCommit}
          disabled={!canCommitNow}
          title={
            canCommitNow
              ? 'Save update to session (Ctrl+Enter)'
              : 'Add a note, screenshot or reference URL first'
          }
        >
          Add Update
        </button>
      </div>

      {showUrlForm && (
        <div className="url-composer">
          <div className="url-composer__row">
            <input
              ref={urlInputRef}
              type="url"
              className="text-input url-composer__url"
              value={pendingUrlValue}
              onChange={(event) => {
                onPendingUrlChange(event.target.value);
                if (pendingUrlError) onClearPendingUrlError();
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
                  event.preventDefault();
                  handleSubmitNewUrl();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setShowUrlForm(false);
                  onClearPendingUrlError();
                }
              }}
              placeholder="https://example.com/reference"
              aria-label="Reference URL"
            />
            <input
              type="text"
              className="text-input url-composer__label"
              value={pendingLabelValue}
              onChange={(event) => onPendingLabelChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
                  event.preventDefault();
                  handleSubmitNewUrl();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setShowUrlForm(false);
                  onClearPendingUrlError();
                }
              }}
              placeholder="Optional label"
              aria-label="Optional reference label"
            />
            <button
              type="button"
              className="button button--compact"
              onClick={handleSubmitNewUrl}
            >
              Add
            </button>
          </div>
          {pendingUrlError && (
            <p className="field-error" role="alert">
              {pendingUrlError}
            </p>
          )}
        </div>
      )}

      {hasAttachments && (
        <div className="quick-capture__attachments">
          {(draft.evidenceScreenshots.length > 0 ||
            draft.referenceScreenshots.length > 0) && (
            <div className="thumb-strip" aria-label="Draft screenshots">
              {draft.evidenceScreenshots.map((shot, idx) => {
                const badge = formatDraftAttachmentLabel(
                  'evidence',
                  idx,
                  committedEvidenceCount,
                );
                return (
                  <div key={shot.id} className="thumb-card thumb-card--evidence">
                    <button
                      type="button"
                      className="thumb-card__preview"
                      onClick={() => onPreviewScreenshot(shot, badge)}
                      title={`Click to enlarge ${badge} (Evidence)`}
                    >
                      <img
                        className="thumb-card__img"
                        src={shot.dataUrl}
                        alt={`${badge} evidence screenshot`}
                      />
                    </button>
                    <div className="thumb-card__bar">
                      <button
                        type="button"
                        className="role-chip role-chip--evidence"
                        onClick={() => onToggleScreenshotRole(shot.id)}
                        title="Draft Evidence screenshot — click to switch to Reference"
                      >
                        {badge}
                      </button>
                      <button
                        type="button"
                        className="thumb-card__remove"
                        onClick={() => onRemoveScreenshot(shot.id)}
                        title="Remove screenshot"
                        aria-label={`Remove ${badge}`}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                );
              })}

              {draft.referenceScreenshots.map((shot, idx) => {
                const badge = formatDraftAttachmentLabel(
                  'reference',
                  idx,
                  committedReferenceCount,
                );
                return (
                  <div key={shot.id} className="thumb-card thumb-card--reference">
                    <button
                      type="button"
                      className="thumb-card__preview"
                      onClick={() => onPreviewScreenshot(shot, badge)}
                      title={`Click to enlarge ${badge} (Reference)`}
                    >
                      <img
                        className="thumb-card__img"
                        src={shot.dataUrl}
                        alt={`${badge} reference screenshot`}
                      />
                    </button>
                    <div className="thumb-card__bar">
                      <button
                        type="button"
                        className="role-chip role-chip--reference"
                        onClick={() => onToggleScreenshotRole(shot.id)}
                        title="Draft Reference screenshot — click to switch to Evidence"
                      >
                        {badge}
                      </button>
                      <button
                        type="button"
                        className="thumb-card__remove"
                        onClick={() => onRemoveScreenshot(shot.id)}
                        title="Remove screenshot"
                        aria-label={`Remove ${badge}`}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {draft.referenceUrls.length > 0 && (
            <ul className="ref-url-list" aria-label="Draft reference URLs">
              {draft.referenceUrls.map((link) => (
                <li key={link.id} className="ref-url-item">
                  {editingLinkId === link.id ? (
                    <div className="ref-url-edit">
                      <div className="url-composer__row">
                        <input
                          type="url"
                          className="text-input url-composer__url"
                          value={editUrlValue}
                          onChange={(event) => {
                            setEditUrlValue(event.target.value);
                            if (editUrlError) setEditUrlError(null);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault();
                              handleSaveEditLink(link.id);
                            } else if (event.key === 'Escape') {
                              event.preventDefault();
                              event.stopPropagation();
                              setEditingLinkId(null);
                              setEditUrlError(null);
                            }
                          }}
                          aria-label="Edit reference URL"
                        />
                        <input
                          type="text"
                          className="text-input url-composer__label"
                          value={editLabelValue}
                          onChange={(event) => setEditLabelValue(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault();
                              handleSaveEditLink(link.id);
                            } else if (event.key === 'Escape') {
                              event.preventDefault();
                              event.stopPropagation();
                              setEditingLinkId(null);
                              setEditUrlError(null);
                            }
                          }}
                          placeholder="Optional label"
                          aria-label="Edit reference label"
                        />
                        <button
                          type="button"
                          className="button button--compact"
                          onClick={() => handleSaveEditLink(link.id)}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="button button--compact"
                          onClick={() => {
                            setEditingLinkId(null);
                            setEditUrlError(null);
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                      {editUrlError && (
                        <p className="field-error" role="alert">
                          {editUrlError}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="ref-url-row">
                      <div className="ref-url-row__content">
                        {link.label && (
                          <span className="ref-url-row__label">{link.label}</span>
                        )}
                        <span className="ref-url-row__url" title={link.url}>
                          {link.url}
                        </span>
                      </div>
                      <div className="ref-url-row__actions">
                        <button
                          type="button"
                          className="mini-action"
                          onClick={() => handleStartEditLink(link)}
                          title="Edit reference link"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="mini-action mini-action--danger"
                          onClick={() => onRemoveReferenceUrl(link.id)}
                          title="Remove reference link"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};

export default QuickCapture;
