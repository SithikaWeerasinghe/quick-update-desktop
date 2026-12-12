import type { ScreenshotRole } from '../types/session';
import Icon from './Icon';

export interface PreviewScreenshotItem {
  id: string;
  role: ScreenshotRole;
  dataUrl: string;
  label: string;
  sourceTitle: string;
  onToggleRole?: () => void;
  onRemove?: () => void;
}

interface ScreenshotPreviewModalProps {
  item: PreviewScreenshotItem;
  onClose: () => void;
}

const ScreenshotPreviewModal = ({ item, onClose }: ScreenshotPreviewModalProps) => {
  const roleLabel = item.role === 'reference' ? 'Reference' : 'Evidence';
  const nextRoleLabel = item.role === 'reference' ? 'Evidence' : 'Reference';

  return (
    <div
      className="preview-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`${item.label} (${roleLabel}) preview`}
      onClick={onClose}
    >
      <div className="preview-modal" onClick={(event) => event.stopPropagation()}>
        <header className="preview-modal__header">
          <div className="preview-modal__meta">
            <span className={`role-badge role-badge--${item.role}`}>
              {item.label} · {roleLabel}
            </span>
            <span className="preview-modal__source">{item.sourceTitle}</span>
          </div>
          <div className="preview-modal__actions">
            {item.onToggleRole && (
              <button
                type="button"
                className="button button--compact"
                onClick={item.onToggleRole}
                title={`Switch screenshot role to ${nextRoleLabel}`}
              >
                Switch to {nextRoleLabel}
              </button>
            )}
            {item.onRemove && (
              <button
                type="button"
                className="button button--compact button--danger"
                onClick={() => {
                  item.onRemove?.();
                  onClose();
                }}
                title="Remove screenshot"
              >
                Remove
              </button>
            )}
            <button
              type="button"
              className="icon-button"
              onClick={onClose}
              title="Close preview (Esc)"
              aria-label="Close preview"
            >
              <Icon name="close" />
            </button>
          </div>
        </header>

        <div className="preview-modal__body">
          <img
            className="preview-modal__image"
            src={item.dataUrl}
            alt={`${item.label} (${roleLabel})`}
          />
        </div>
      </div>
    </div>
  );
};

export default ScreenshotPreviewModal;
