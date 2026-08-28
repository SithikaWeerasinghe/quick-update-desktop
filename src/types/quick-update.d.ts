import type {
  ClearResult,
  SaveResult,
  SessionPayload,
  SessionState,
  SummaryRequest,
  SummaryResult,
} from './session';

export interface QuickUpdateAPI {
  minimize: () => void;
  close: () => void;
  toggleAlwaysOnTop: () => Promise<boolean>;
  getAlwaysOnTop: () => Promise<boolean>;
  readClipboardImage: () => Promise<string | null>;
  writeClipboardText: (text: string) => Promise<boolean>;
  loadSession: () => Promise<SessionState>;
  saveSession: (payload: SessionPayload) => Promise<SaveResult>;
  clearSession: () => Promise<ClearResult>;
  generateMeetingSummary: (request: SummaryRequest) => Promise<SummaryResult>;
}

declare global {
  interface Window {
    quickUpdate: QuickUpdateAPI;
  }
}

export {};
