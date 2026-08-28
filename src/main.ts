import { app, BrowserWindow, clipboard, ipcMain, Menu } from 'electron';
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { IPC_CHANNELS } from './ipc-channels';
import {
  clearSession,
  isValidSessionPayload,
  loadSession,
  saveSession,
} from './session-store';
import type { ClearResult, SaveResult, SessionState, SummaryResult } from './types/session';
import { readAnthropicApiKey } from './ai/api-key';
import { createAnthropicProvider } from './ai/anthropic-provider';
import { generateSummary } from './ai/summary-service';
import { isValidSummaryRequest } from './ai/request-validation';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

// Only one Quick Update may run at a time: a second instance would share the
// same session storage as the first and could overwrite the live meeting.
const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;

const isFromMainWindow = (event: IpcMainEvent | IpcMainInvokeEvent): boolean =>
  mainWindow !== null && event.sender === mainWindow.webContents;

const createWindow = () => {
  mainWindow = new BrowserWindow({
    title: 'Quick Update',
    width: 420,
    height: 620,
    minWidth: 360,
    minHeight: 480,
    center: true,
    frame: false,
    resizable: true,
    maximizable: false,
    fullscreenable: false,
    backgroundColor: '#1b1c1f',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }

  if (!app.isPackaged) {
    const toggleDevToolsOnF12 = (_event: Electron.Event, input: Electron.Input) => {
      if (input.type === 'keyDown' && input.key === 'F12') {
        mainWindow?.webContents.toggleDevTools();
      }
    };

    // DevTools is its own separate WebContents, so once it has focus, key
    // presses no longer reach mainWindow.webContents — listen on both.
    mainWindow.webContents.on('before-input-event', toggleDevToolsOnF12);
    mainWindow.webContents.on('devtools-opened', () => {
      const devTools = mainWindow?.webContents.devToolsWebContents;
      if (!devTools) return;
      // Re-attaching on every open would stack listeners and cancel itself out.
      devTools.removeListener('before-input-event', toggleDevToolsOnF12);
      devTools.on('before-input-event', toggleDevToolsOnF12);
    });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
};

ipcMain.on(IPC_CHANNELS.MINIMIZE, (event) => {
  if (!isFromMainWindow(event)) return;
  mainWindow?.minimize();
});

ipcMain.on(IPC_CHANNELS.CLOSE, (event) => {
  if (!isFromMainWindow(event)) return;
  mainWindow?.close();
});

ipcMain.handle(IPC_CHANNELS.TOGGLE_ALWAYS_ON_TOP, (event) => {
  if (!isFromMainWindow(event) || !mainWindow) return false;
  const next = !mainWindow.isAlwaysOnTop();
  mainWindow.setAlwaysOnTop(next);
  return next;
});

ipcMain.handle(IPC_CHANNELS.GET_ALWAYS_ON_TOP, (event) => {
  if (!isFromMainWindow(event) || !mainWindow) return false;
  return mainWindow.isAlwaysOnTop();
});

ipcMain.handle(IPC_CHANNELS.READ_CLIPBOARD_IMAGE, (event) => {
  if (!isFromMainWindow(event)) return null;
  const image = clipboard.readImage();
  return image.isEmpty() ? null : image.toDataURL();
});

ipcMain.handle(IPC_CHANNELS.WRITE_CLIPBOARD_TEXT, (event, text: unknown) => {
  if (!isFromMainWindow(event) || typeof text !== 'string') return false;
  clipboard.writeText(text);
  return true;
});

ipcMain.handle(IPC_CHANNELS.LOAD_SESSION, async (event): Promise<SessionState> => {
  if (!isFromMainWindow(event)) return { updates: [], summary: '' };

  try {
    return await loadSession();
  } catch (error) {
    console.warn('[quick-update] Could not load the saved session:', error);
    return { updates: [], summary: '' };
  }
});

ipcMain.handle(
  IPC_CHANNELS.SAVE_SESSION,
  async (event, payload: unknown): Promise<SaveResult> => {
    if (!isFromMainWindow(event)) return { ok: false, error: 'Unrecognised sender.' };
    if (!isValidSessionPayload(payload)) return { ok: false, error: 'Invalid session payload.' };

    try {
      return { ok: true, storedIds: await saveSession(payload) };
    } catch (error) {
      console.warn('[quick-update] Could not save the session:', error);
      return { ok: false, error: String(error) };
    }
  },
);

ipcMain.handle(IPC_CHANNELS.CLEAR_SESSION, async (event): Promise<ClearResult> => {
  if (!isFromMainWindow(event)) return { ok: false, error: 'Unrecognised sender.' };

  try {
    await clearSession();
    return { ok: true };
  } catch (error) {
    console.warn('[quick-update] Could not clear the saved session:', error);
    return { ok: false, error: String(error) };
  }
});

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
const summaryProvider = createAnthropicProvider(readAnthropicApiKey);

ipcMain.handle(
  IPC_CHANNELS.GENERATE_SUMMARY,
  async (event, request: unknown): Promise<SummaryResult> => {
    if (!isFromMainWindow(event)) return { ok: false, error: 'Unrecognised sender.' };
    if (!isValidSummaryRequest(request)) {
      return { ok: false, error: 'These updates are too large to summarise.' };
    }
    if (!summaryProvider.isConfigured()) {
      return { ok: false, error: 'Claude API key is not configured.' };
    }

    // Errors are turned into messages inside the service; nothing here logs the key.
    return generateSummary(request.updates, summaryProvider);
  },
);

// Launching Quick Update again surfaces the window that is already open rather
// than starting a second copy. The always-on-top state is deliberately left
// alone, and the running session is never reloaded or cleared.
app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
});

app.on('ready', () => {
  if (!hasSingleInstanceLock) return;
  Menu.setApplicationMenu(null);
  createWindow();
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
