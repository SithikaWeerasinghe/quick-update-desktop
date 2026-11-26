import type { ThemeMode } from '../types/session';

interface TitleBarProps {
  pinned: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onTogglePin: () => void;
  onMinimize: () => void;
  onClose: () => void;
}

const TitleBar = ({
  pinned,
  theme,
  onToggleTheme,
  onTogglePin,
  onMinimize,
  onClose,
}: TitleBarProps) => {
  const isLight = theme === 'light';
  const nextThemeLabel = isLight ? 'Switch to dark theme' : 'Switch to light theme';

  return (
    <header className="title-bar">
      <div className="title-bar__brand">
        <svg
          className="title-bar__logo"
          viewBox="0 0 24 24"
          width="15"
          height="15"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="2"
            y="2"
            width="20"
            height="20"
            rx="5"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <rect x="6" y="6.5" width="8.5" height="2.2" rx="1.1" fill="currentColor" />
          <rect x="6" y="10.9" width="12" height="2.2" rx="1.1" fill="currentColor" />
          <rect x="6" y="15.3" width="6.5" height="2.2" rx="1.1" fill="#f59e0b" />
          <circle cx="16.2" cy="16.4" r="1.9" fill="#38bdf8" />
        </svg>
        <span className="title-bar__label">Quick Update</span>
      </div>

      <div className="title-bar__controls">
        <button
          type="button"
          className="title-bar__button title-bar__button--theme"
          onClick={onToggleTheme}
          title={nextThemeLabel}
          aria-label={nextThemeLabel}
        >
          {isLight ? (
            <svg
              viewBox="0 0 16 16"
              width="13"
              height="13"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M13.2 9.8A5.5 5.5 0 0 1 6.2 2.8a5.5 5.5 0 1 0 7 7z" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 16 16"
              width="13"
              height="13"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            >
              <circle cx="8" cy="8" r="3" />
              <line x1="8" y1="1.5" x2="8" y2="3" />
              <line x1="8" y1="13" x2="8" y2="14.5" />
              <line x1="1.5" y1="8" x2="3" y2="8" />
              <line x1="13" y1="8" x2="14.5" y2="8" />
              <line x1="3.4" y1="3.4" x2="4.5" y2="4.5" />
              <line x1="11.5" y1="11.5" x2="12.6" y2="12.6" />
              <line x1="12.6" y1="3.4" x2="11.5" y2="4.5" />
              <line x1="4.5" y1="11.5" x2="3.4" y2="12.6" />
            </svg>
          )}
        </button>
        <button
          type="button"
          className={`title-bar__button title-bar__button--pin${pinned ? ' is-active' : ''}`}
          onClick={onTogglePin}
          aria-pressed={pinned}
          title={pinned ? 'Unpin window' : 'Keep window on top'}
          aria-label={pinned ? 'Unpin window' : 'Keep window on top'}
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
          aria-label="Minimize"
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
          aria-label="Close"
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
