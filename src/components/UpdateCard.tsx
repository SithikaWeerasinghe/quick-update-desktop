import { useEffect, useRef, useState } from 'react';
import type {
  ReferenceLink,
  ScreenshotAttachment,
  ScreenshotRole,
  Update,
} from '../types/session';
import { formatAttachmentLabel, formatUpdateTimestamp } from '../utils/update-model';

interface UpdateCardProps {
  update: Update;
  index: number;
  attachmentLabelMap: ReadonlyMap<string, string>;
  isActive: boolean;
  shouldFocus: boolean;
  onSelect: () => void;
  onFocusHandled: () => void;
  onNoteChange: (note: string) => void;
  onRemove: () => void;
  onPasteScreenshot: (role: ScreenshotRole) => void;
  onToggleScreenshotRole: (attachmentId: string) => void;
  onRemoveScreenshot: (attachmentId: string) => void;
  onPreviewScreenshot: (
    attachment: ScreenshotAttachment,
    label: string,
    sourceTitle: string,
  ) => void;
  onAddReferenceUrl: (url: string, label?: string) => { ok: boolean; error?: string };
  onUpdateReferenceUrl: (
    referenceId: string,
    url: string,
    label?: string,
  ) => { ok: boolean; error?: string };
  onRemoveReferenceUrl: (referenceId: string) => void;
  onOpenExternalUrl?: (url: string) => void;
}

const UpdateCard = ({
  update,
  index,
  attachmentLabelMap,
  isActive,
  shouldFocus,
  onSelect,
  onFocusHandled,
  onNoteChange,
  onRemove,
  onPasteScreenshot,
  onToggleScreenshotRole,
  onRemoveScreenshot,
  onPreviewScreenshot,
  onAddReferenceUrl,
  onUpdateReferenceUrl,
  onRemoveReferenceUrl,
  onOpenExternalUrl,
}: UpdateCardProps) => {
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);

  const [showUrlForm, setShowUrlForm] = useState(false);
  const [urlValue, setUrlValue] = useState('');
  const [labelValue, setLabelValue] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [editUrlValue, setEditUrlValue] = useState('');
  const [editLabelValue, setEditLabelValue] = useState('');
  const [editUrlError, setEditUrlError] = useState<string | null>(null);

  useEffect(() => {
    if (!shouldFocus) return;
    noteRef.current?.focus();
    onFocusHandled();
  }, [shouldFocus, onFocusHandled]);

  useEffect(() => {
    const field = noteRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight}px`;
  }, [update.note]);

  const label = `Update ${String(index + 1).padStart(2, '0')}`;
  const timeDisplay = formatUpdateTimestamp(update.createdAt);

  const handleToggleUrlForm = () => {
    setShowUrlForm((prev) => {
      const next = !prev;
      if (next) {
        window.setTimeout(() => urlInputRef.current?.focus(), 0);
      } else {
        setUrlError(null);
      }
      return next;
    });
  };

  const handleSubmitNewUrl = () => {
    const result = onAddReferenceUrl(urlValue, labelValue);
    if (!result.ok) {
      setUrlError(result.error ?? 'Invalid reference URL.');
      return;
    }

    setUrlValue('');
    setLabelValue('');
    setUrlError(null);
    setShowUrlForm(false);
  };

  const handleStartEditLink = (link: ReferenceLink) => {
    setEditingLinkId(link.id);
    setEditUrlValue(link.url);
    setEditLabelValue(link.label ?? '');
    setEditUrlError(null);
  };

  const handleSaveEditLink = (referenceId: string) => {
    const result = onUpdateReferenceUrl(referenceId, editUrlValue, editLabelValue);
    if (!result.ok) {
      setEditUrlError(result.error ?? 'Invalid reference URL.');
      return;
    }

    setEditingLinkId(null);
    setEditUrlError(null);
  };

  const getBadgeLabel = (shot: ScreenshotAttachment, fallbackIndex: number): string =>
    attachmentLabelMap.get(shot.id) ??
    formatAttachmentLabel(shot.role, fallbackIndex + 1);

  return (
    <article
      className={`update-card${isActive ? ' update-card--active' : ''}`}
      onFocusCapture={onSelect}
      onClick={onSelect}
    >
      <header className="update-card__header">
        <div className="update-card__title-group">
          <span className="update-card__number">{label}</span>
          {timeDisplay && (
            <time
              className="update-card__time"
              dateTime={update.createdAt}
              title={update.createdAt}
            >
              {timeDisplay}
            </time>
          )}
        </div>

        <div className="update-card__actions">
          <button
            type="button"
            className="mini-action"
            onClick={() => onPasteScreenshot('evidence')}
            title="Paste Evidence screenshot into this update (Ctrl+V when focused)"
          >
            +Evid
          </button>
          <button
            type="button"
            className="mini-action"
            onClick={() => onPasteScreenshot('reference')}
            title="Paste Reference screenshot into this update (Ctrl+Shift+V when focused)"
          >
            +Ref
          </button>
          <button
            type="button"
            className={`mini-action${showUrlForm ? ' is-active' : ''}`}
            onClick={handleToggleUrlForm}
            aria-expanded={showUrlForm}
            title="Add reference URL to this update"
          >
            +URL
          </button>
          <button
            type="button"
            className="icon-button icon-button--danger"
            onClick={onRemove}
            title={`Remove ${label}`}
            aria-label={`Remove ${label}`}
          >
            <svg
              viewBox="0 0 16 16"
              width="11"
              height="11"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            >
              <line x1="4" y1="4" x2="12" y2="12" />
              <line x1="12" y1="4" x2="4" y2="12" />
            </svg>
          </button>
        </div>
      </header>

      <textarea
        ref={noteRef}
        className="note-input"
        value={update.note}
        onChange={(event) => onNoteChange(event.target.value)}
        placeholder="Add or edit note for this update…"
        rows={2}
      />

      {showUrlForm && (
        <div className="url-composer url-composer--card">
          <div className="url-composer__row">
            <input
              ref={urlInputRef}
              type="url"
              className="text-input url-composer__url"
              value={urlValue}
              onChange={(event) => {
                setUrlValue(event.target.value);
                if (urlError) setUrlError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  handleSubmitNewUrl();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setShowUrlForm(false);
                  setUrlError(null);
                }
              }}
              placeholder="https://example.com/reference"
              aria-label={`Add reference URL to ${label}`}
            />
            <input
              type="text"
              className="text-input url-composer__label"
              value={labelValue}
              onChange={(event) => setLabelValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  handleSubmitNewUrl();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setShowUrlForm(false);
                  setUrlError(null);
                }
              }}
              placeholder="Optional label"
              aria-label={`Reference label for ${label}`}
            />
            <button
              type="button"
              className="button button--compact"
              onClick={handleSubmitNewUrl}
            >
              Add
            </button>
          </div>
          {urlError && (
            <p className="field-error" role="alert">
              {urlError}
            </p>
          )}
        </div>
      )}

      {update.evidenceScreenshots.length > 0 && (
        <div className="shot-group">
          <div className="shot-group__header">
            <span className="shot-group__label shot-group__label--evidence">
              Evidence ({update.evidenceScreenshots.length})
            </span>
          </div>
          <div className="thumb-strip">
            {update.evidenceScreenshots.map((shot, idx) => {
              const badge = getBadgeLabel(shot, idx);
              return (
                <div key={shot.id} className="thumb-card thumb-card--evidence">
                  <button
                    type="button"
                    className="thumb-card__preview"
                    onClick={() => onPreviewScreenshot(shot, badge, label)}
                    title={`Click to enlarge ${badge} (Evidence)`}
                  >
                    <img
                      className="thumb-card__img"
                      src={shot.dataUrl}
                      alt={`${label} ${badge} evidence screenshot`}
                    />
                  </button>
                  <div className="thumb-card__bar">
                    <button
                      type="button"
                      className="role-chip role-chip--evidence"
                      onClick={() => onToggleScreenshotRole(shot.id)}
                      title="Evidence screenshot — click to switch to Reference"
                    >
                      {badge} · Evid
                    </button>
                    <button
                      type="button"
                      className="thumb-card__remove"
                      onClick={() => onRemoveScreenshot(shot.id)}
                      title={`Remove ${badge}`}
                      aria-label={`Remove ${badge}`}
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {update.referenceScreenshots.length > 0 && (
        <div className="shot-group">
          <div className="shot-group__header">
            <span className="shot-group__label shot-group__label--reference">
              Reference ({update.referenceScreenshots.length})
            </span>
          </div>
          <div className="thumb-strip">
            {update.referenceScreenshots.map((shot, idx) => {
              const badge = getBadgeLabel(shot, idx);
              return (
                <div key={shot.id} className="thumb-card thumb-card--reference">
                  <button
                    type="button"
                    className="thumb-card__preview"
                    onClick={() => onPreviewScreenshot(shot, badge, label)}
                    title={`Click to enlarge ${badge} (Reference)`}
                  >
                    <img
                      className="thumb-card__img"
                      src={shot.dataUrl}
                      alt={`${label} ${badge} reference screenshot`}
                    />
                  </button>
                  <div className="thumb-card__bar">
                    <button
                      type="button"
                      className="role-chip role-chip--reference"
                      onClick={() => onToggleScreenshotRole(shot.id)}
                      title="Reference screenshot — click to switch to Evidence"
                    >
                      {badge} · Ref
                    </button>
                    <button
                      type="button"
                      className="thumb-card__remove"
                      onClick={() => onRemoveScreenshot(shot.id)}
                      title={`Remove ${badge}`}
                      aria-label={`Remove ${badge}`}
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {update.referenceUrls.length > 0 && (
        <ul className="ref-url-list ref-url-list--card" aria-label={`${label} reference URLs`}>
          {update.referenceUrls.map((link) => (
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
                    {onOpenExternalUrl ? (
                      <button
                        type="button"
                        className="ref-url-row__link"
                        onClick={() => onOpenExternalUrl(link.url)}
                        title={`Open ${link.url}`}
                      >
                        {link.url}
                      </button>
                    ) : (
                      <span className="ref-url-row__url" title={link.url}>
                        {link.url}
                      </span>
                    )}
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
    </article>
  );
};

export default UpdateCard;
