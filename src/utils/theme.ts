import type { ThemeMode } from '../types/session';

export const DEFAULT_THEME: ThemeMode = 'dark';
export const THEME_STORAGE_KEY = 'quick-update-theme';

// Keep the stored values so existing preferences and older sessions retain their appearance.
export const APPEARANCE_MODE_LABELS: Record<ThemeMode, string> = {
  dark: 'Developer Mode',
  light: 'QA / General Mode',
};

export const isValidThemeMode = (value: unknown): value is ThemeMode =>
  value === 'dark' || value === 'light';

export const resolveThemeMode = (value: unknown): ThemeMode =>
  isValidThemeMode(value) ? value : DEFAULT_THEME;

export const getNextThemeMode = (current: ThemeMode): ThemeMode =>
  current === 'dark' ? 'light' : 'dark';

/**
 * Applies the selected theme to the document root (`data-theme` attribute and
 * `color-scheme` property) and caches it in `localStorage` so subsequent startups
 * can apply it synchronously before the first paint.
 */
export const applyThemeToDocument = (theme: ThemeMode): void => {
  const safeTheme = resolveThemeMode(theme);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-theme', safeTheme);
    document.documentElement.style.colorScheme = safeTheme;
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_STORAGE_KEY, safeTheme);
    }
  } catch {
    // Ignore localStorage errors in restricted contexts; theme is also persisted via session-store.
  }
};

/**
 * Reads the cached theme synchronously on startup before the async IPC session load finishes.
 */
export const readCachedThemeFromStorage = (): ThemeMode => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (isValidThemeMode(stored)) return stored;
    }
  } catch {
    // Ignore storage read errors.
  }
  return DEFAULT_THEME;
};
