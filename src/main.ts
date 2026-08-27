import { app, BrowserWindow, ipcMain, Menu } from 'electron';
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { IPC_CHANNELS } from './ipc-channels';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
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
    mainWindow.webContents.on('before-input-event', (_event, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') {
        mainWindow?.webContents.toggleDevTools();
      }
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

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.on('ready', () => {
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
