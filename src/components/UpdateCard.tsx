import { useEffect, useRef } from 'react';
import type { Update } from '../types/session';

interface UpdateCardProps {
  update: Update;
  index: number;
  shouldFocus: boolean;
  onFocusHandled: () => void;
  onNoteChange: (note: string) => void;
  onRemove: () => void;
  onRemoveScreenshot: () => void;
}

const UpdateCard = ({
  update,
  index,
  shouldFocus,
  onFocusHandled,
  onNoteChange,
  onRemove,
  onRemoveScreenshot,
}: UpdateCardProps) => {
  const noteRef = useRef<HTMLTextAreaElement>(null);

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

  return (
    <article className="update-card">
      <header className="update-card__header">
        <span className="update-card__number">{label}</span>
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
      </header>

      {update.screenshot && (
        <div className="shot">
          <img className="shot__image" src={update.screenshot} alt={`${label} screenshot`} />
          <button
            type="button"
            className="shot__remove"
            onClick={onRemoveScreenshot}
            title="Remove screenshot"
            aria-label="Remove screenshot"
          >
            <svg
              viewBox="0 0 16 16"
              width="11"
              height="11"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            >
              <line x1="4" y1="4" x2="12" y2="12" />
              <line x1="12" y1="4" x2="4" y2="12" />
            </svg>
          </button>
        </div>
      )}

      <textarea
        ref={noteRef}
        className="note-input"
        value={update.note}
        onChange={(event) => onNoteChange(event.target.value)}
        placeholder="What did the supervisor say about this?"
        rows={2}
      />
    </article>
  );
};

export default UpdateCard;
