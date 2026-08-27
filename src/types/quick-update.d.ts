export interface QuickUpdateAPI {
  minimize: () => void;
  close: () => void;
  toggleAlwaysOnTop: () => Promise<boolean>;
  getAlwaysOnTop: () => Promise<boolean>;
  readClipboardImage: () => Promise<string | null>;
  writeClipboardText: (text: string) => Promise<boolean>;
}

declare global {
  interface Window {
    quickUpdate: QuickUpdateAPI;
  }
}

export {};
