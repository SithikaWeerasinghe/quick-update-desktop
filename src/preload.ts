import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from './ipc-channels';
import type { QuickUpdateAPI } from './types/quick-update';

const quickUpdateApi: QuickUpdateAPI = {
  minimize: () => ipcRenderer.send(IPC_CHANNELS.MINIMIZE),
  close: () => ipcRenderer.send(IPC_CHANNELS.CLOSE),
  toggleAlwaysOnTop: () => ipcRenderer.invoke(IPC_CHANNELS.TOGGLE_ALWAYS_ON_TOP),
  getAlwaysOnTop: () => ipcRenderer.invoke(IPC_CHANNELS.GET_ALWAYS_ON_TOP),
  readClipboardImage: () => ipcRenderer.invoke(IPC_CHANNELS.READ_CLIPBOARD_IMAGE),
  writeClipboardText: (text: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.WRITE_CLIPBOARD_TEXT, text),
};

contextBridge.exposeInMainWorld('quickUpdate', quickUpdateApi);
