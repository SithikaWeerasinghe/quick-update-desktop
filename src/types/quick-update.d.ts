export interface QuickUpdateAPI {
  minimize: () => void;
  close: () => void;
  toggleAlwaysOnTop: () => Promise<boolean>;
  getAlwaysOnTop: () => Promise<boolean>;
}

declare global {
  interface Window {
    quickUpdate: QuickUpdateAPI;
  }
}

export {};
