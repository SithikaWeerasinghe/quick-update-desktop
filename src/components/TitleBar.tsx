import type { ThemeMode } from '../types/session';
import { APPEARANCE_MODE_LABELS, getNextThemeMode } from '../utils/theme';
import Icon from './Icon';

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
  const activeModeLabel = APPEARANCE_MODE_LABELS[theme];
  const switchLabel = `Switch to ${APPEARANCE_MODE_LABELS[getNextThemeMode(theme)]}`;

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
          <rect x="6" y="15.3" width="6.5" height="2.2" rx="1.1" fill="var(--evidence-text)" />
          <circle cx="16.2" cy="16.4" r="1.9" fill="var(--reference-text)" />
        </svg>
        <span className="title-bar__label">Quick Update</span>
      </div>

      <div className="title-bar__controls">
        <button
          type="button"
          className="title-bar__button title-bar__button--theme"
          onClick={onToggleTheme}
          title={switchLabel}
          aria-label={`${activeModeLabel}. ${switchLabel}`}
        >
          <Icon name={theme === 'dark' ? 'code' : 'clipboard'} />
          <span>{activeModeLabel}</span>
        </button>
        <button
          type="button"
          className={`title-bar__button title-bar__button--pin${pinned ? ' is-active' : ''}`}
          onClick={onTogglePin}
          aria-pressed={pinned}
          title={pinned ? 'Unpin window' : 'Keep window on top'}
          aria-label={pinned ? 'Unpin window' : 'Keep window on top'}
        >
          <Icon name="pin" />
        </button>
        <button
          type="button"
          className="title-bar__button"
          onClick={onMinimize}
          title="Minimize"
          aria-label="Minimize"
        >
          <Icon name="minimize" />
        </button>
        <button
          type="button"
          className="title-bar__button title-bar__button--close"
          onClick={onClose}
          title="Close"
          aria-label="Close"
        >
          <Icon name="close" />
        </button>
      </div>
    </header>
  );
};

export default TitleBar;
