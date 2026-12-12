import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from './ipc-channels';
import type { QuickUpdateAPI } from './types/quick-update';
import type { SessionPayload } from './types/session';

const quickUpdateApi: QuickUpdateAPI = {
  minimize: () => ipcRenderer.send(IPC_CHANNELS.MINIMIZE),
  close: () => ipcRenderer.send(IPC_CHANNELS.CLOSE),
  onPrepareClose: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on(IPC_CHANNELS.PREPARE_CLOSE, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.PREPARE_CLOSE, handler);
    };
  },
  toggleAlwaysOnTop: () => ipcRenderer.invoke(IPC_CHANNELS.TOGGLE_ALWAYS_ON_TOP),
  getAlwaysOnTop: () => ipcRenderer.invoke(IPC_CHANNELS.GET_ALWAYS_ON_TOP),
  readClipboardImage: () => ipcRenderer.invoke(IPC_CHANNELS.READ_CLIPBOARD_IMAGE),
  writeClipboardImage: (dataUrl: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.WRITE_CLIPBOARD_IMAGE, dataUrl),
  writeClipboardText: (text: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.WRITE_CLIPBOARD_TEXT, text),
  loadSession: () => ipcRenderer.invoke(IPC_CHANNELS.LOAD_SESSION),
  saveSession: (payload: SessionPayload) =>
    ipcRenderer.invoke(IPC_CHANNELS.SAVE_SESSION, payload),
  clearSession: () => ipcRenderer.invoke(IPC_CHANNELS.CLEAR_SESSION),
  openExternalUrl: (url: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.OPEN_EXTERNAL_URL, url),
};

contextBridge.exposeInMainWorld('quickUpdate', quickUpdateApi);
