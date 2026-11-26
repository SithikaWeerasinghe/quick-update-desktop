import type {
  ClearResult,
  SaveResult,
  SessionPayload,
  SessionState,
} from './session';

export interface QuickUpdateAPI {
  minimize: () => void;
  close: () => void;
  onPrepareClose?: (callback: () => void) => () => void;
  toggleAlwaysOnTop: () => Promise<boolean>;
  getAlwaysOnTop: () => Promise<boolean>;
  readClipboardImage: () => Promise<string | null>;
  writeClipboardImage: (dataUrl: string) => Promise<boolean>;
  writeClipboardText: (text: string) => Promise<boolean>;
  loadSession: () => Promise<SessionState>;
  saveSession: (payload: SessionPayload) => Promise<SaveResult>;
  clearSession: () => Promise<ClearResult>;
  openExternalUrl: (url: string) => Promise<boolean>;
}

declare global {
  interface Window {
    quickUpdate: QuickUpdateAPI;
  }
}

export {};
