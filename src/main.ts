import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  Menu,
  nativeImage,
  shell,
} from 'electron';
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import started from 'electron-squirrel-startup';
import { IPC_CHANNELS } from './ipc-channels';
import {
  clearSession,
  isValidSessionPayload,
  loadSession,
  saveSession,
  waitForPendingSessionOperations,
} from './session-store';
import type { ClearResult, SaveResult, SessionState } from './types/session';
import type { ClipboardImageWriteResult } from './types/quick-update';
import {
  MAX_IMAGE_DIMENSION_PX,
  MAX_IMAGE_PIXEL_AREA,
  validateImageDataUrl,
} from './utils/screenshot-export';
import { validateReferenceUrl } from './utils/update-model';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

// Keep the existing profile when the public product name changes.
const userDataOverride = app.commandLine.getSwitchValue('user-data-dir');
app.setPath('userData', userDataOverride
  ? path.resolve(userDataOverride)
  : path.join(app.getPath('appData'), 'quick-update-desktop'));

if (process.platform === 'win32' && app.isPackaged) {
  app.setAppUserModelId('com.squirrel.quick_update_desktop.quick-update-desktop');
}

// Only one Quick Update may run at a time: a second instance would share the
// same session storage as the first and could overwrite the live meeting.
const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
let isClosingSafe = false;

const rendererFile = path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`);
const devUrl = app.isPackaged ? undefined : MAIN_WINDOW_VITE_DEV_SERVER_URL;
const trustedUrl = new URL(devUrl || pathToFileURL(rendererFile).href);
const isTrustedDocument = (value: string): boolean => {
  try {
    const url = new URL(value);
    url.hash = '';
    return url.href === trustedUrl.href;
  } catch {
    return false;
  }
};

const isFromMainWindow = (event: IpcMainEvent | IpcMainInvokeEvent): boolean => {
  const frame = event.senderFrame;
  return mainWindow !== null && event.sender === mainWindow.webContents &&
    frame !== null && frame === event.sender.mainFrame && isTrustedDocument(frame.url);
};

const CLOSE_FLUSH_TIMEOUT_MS = 1_200;

const createWindow = () => {
  isClosingSafe = false;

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
    ...(process.platform === 'win32' && app.isPackaged
      ? { icon: path.join(process.resourcesPath, 'icon.ico') }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  });

  // Prevent unintended popup windows or external renderer navigation.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  mainWindow.webContents.session.setPermissionCheckHandler(() => false);
  mainWindow.webContents.on('will-frame-navigate', (event) => {
    if (!event.isMainFrame || !isTrustedDocument(event.url)) event.preventDefault();
  });
  mainWindow.webContents.on('will-redirect', (event) => event.preventDefault());

  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(rendererFile);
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

  // Bounded close-and-save coordination: notify renderer to flush any pending
  // debounce/draft and wait for the session-store disk queue to drain before closing.
  mainWindow.on('close', (event) => {
    if (isClosingSafe || !mainWindow) return;
    event.preventDefault();
    isClosingSafe = true;

    try {
      mainWindow.webContents.send(IPC_CHANNELS.PREPARE_CLOSE);
    } catch {
      // Renderer may already be disposed.
    }

    const waitWithBound = Promise.race([
      // Brief 60ms window for renderer IPC save invocation to enqueue, then await disk queue
      new Promise<void>((resolve) => setTimeout(resolve, 60)).then(() =>
        waitForPendingSessionOperations(),
      ),
      new Promise<void>((resolve) => setTimeout(resolve, CLOSE_FLUSH_TIMEOUT_MS)),
    ]);

    void waitWithBound.finally(() => {
      mainWindow?.destroy();
    });
  });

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
  if (image.isEmpty()) return null;
  const { width, height } = image.getSize();
  if (
    width <= 0 ||
    height <= 0 ||
    width > MAX_IMAGE_DIMENSION_PX ||
    height > MAX_IMAGE_DIMENSION_PX ||
    width * height > MAX_IMAGE_PIXEL_AREA
  ) {
    return null;
  }
  return image.toDataURL();
});

ipcMain.handle(IPC_CHANNELS.WRITE_CLIPBOARD_IMAGE, (event, dataUrl: unknown): ClipboardImageWriteResult => {
  if (!isFromMainWindow(event)) return { ok: false, error: 'Clipboard request denied.' };
  const validation = validateImageDataUrl(dataUrl);
  if (!validation.ok || typeof dataUrl !== 'string') {
    return { ok: false, error: validation.error ?? 'Invalid image payload.' };
  }
  // The renderer exports PNG. Require dimensions that were checked before native decoding.
  if (validation.mimeType !== 'image/png' || !validation.width || !validation.height) {
    return { ok: false, error: 'Clipboard export requires a bounded PNG image.' };
  }

  try {
    const image = nativeImage.createFromDataURL(dataUrl.trim());
    if (image.isEmpty()) return { ok: false, error: 'Electron could not decode the image.' };
    const { width, height } = image.getSize();
    if (
      width <= 0 ||
      height <= 0 ||
      width > MAX_IMAGE_DIMENSION_PX ||
      height > MAX_IMAGE_DIMENSION_PX ||
      width * height > MAX_IMAGE_PIXEL_AREA
    ) {
      return { ok: false, error: 'Image dimensions exceed safe clipboard bounds.' };
    }
    clipboard.writeImage(image);
    const pasted = clipboard.readImage();
    const pastedSize = pasted.getSize();
    if (pasted.isEmpty() || pastedSize.width !== width || pastedSize.height !== height) {
      return { ok: false, error: 'The clipboard did not return the expected image after writing.' };
    }
    return { ok: true };
  } catch (error) {
    console.warn('[quick-update] Could not write image to clipboard:', error);
    return { ok: false, error: 'Could not write or verify the operating system clipboard.' };
  }
});

ipcMain.handle(IPC_CHANNELS.WRITE_CLIPBOARD_TEXT, (event, text: unknown) => {
  if (!isFromMainWindow(event) || typeof text !== 'string' || text.length > 400_000) return false;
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

ipcMain.handle(IPC_CHANNELS.OPEN_EXTERNAL_URL, async (event, rawUrl: unknown): Promise<boolean> => {
  if (!isFromMainWindow(event)) return false;
  const validation = validateReferenceUrl(rawUrl);
  if (!validation.ok || !validation.url) return false;

  try {
    await shell.openExternal(validation.url);
    return true;
  } catch (error) {
    console.warn('[quick-update] Could not open external reference URL:', error);
    return false;
  }
});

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
