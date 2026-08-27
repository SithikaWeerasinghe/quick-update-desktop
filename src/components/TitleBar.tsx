interface TitleBarProps {
  pinned: boolean;
  onTogglePin: () => void;
  onMinimize: () => void;
  onClose: () => void;
}

const TitleBar = ({ pinned, onTogglePin, onMinimize, onClose }: TitleBarProps) => {
  return (
    <header className="title-bar">
      <span className="title-bar__label">Quick Update</span>
      <div className="title-bar__controls">
        <button
          type="button"
          className={`title-bar__button title-bar__button--pin${pinned ? ' is-active' : ''}`}
          onClick={onTogglePin}
          aria-pressed={pinned}
          title={pinned ? 'Unpin window' : 'Keep window on top'}
        >
          <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor">
            <path d="M8 1a3 3 0 0 0-3 3c0 1.09.49 1.98 1.2 2.6L5 10h2.25v5l.75 1 .75-1v-5H11l-1.2-3.4A3 3 0 0 0 11 4a3 3 0 0 0-3-3z" />
          </svg>
        </button>
        <button
          type="button"
          className="title-bar__button"
          onClick={onMinimize}
          title="Minimize"
        >
          <svg viewBox="0 0 16 16" width="12" height="12">
            <rect x="3" y="7.25" width="10" height="1.5" fill="currentColor" />
          </svg>
        </button>
        <button
          type="button"
          className="title-bar__button title-bar__button--close"
          onClick={onClose}
          title="Close"
        >
          <svg
            viewBox="0 0 16 16"
            width="12"
            height="12"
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
  );
};

export default TitleBar;
