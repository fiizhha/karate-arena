import { app, BrowserWindow, ipcMain, Menu, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const preload = path.join(__dirname, '../preload/index.cjs');

let operatorWindow: BrowserWindow | null = null;
let displayWindow: BrowserWindow | null = null;
let latestScoreboard: unknown = null;

function rendererFile(): string {
  return path.join(__dirname, '../renderer/index.html');
}

function loadRenderer(window: BrowserWindow, hash: string): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl) {
    void window.loadURL(`${devUrl}#${hash}`);
  } else {
    void window.loadFile(rendererFile(), { hash });
  }
}

function secureWebContents(window: BrowserWindow): void {
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    const current = window.webContents.getURL();
    if (url !== current) event.preventDefault();
  });
}

function createOperatorWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1180,
    minHeight: 720,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f6f3ec',
    title: 'Tatami Arena — Operator',
    webPreferences: {
      preload,
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  secureWebContents(window);
  window.once('ready-to-show', () => window.show());
  window.on('closed', () => {
    operatorWindow = null;
    if (displayWindow && !displayWindow.isDestroyed()) displayWindow.close();
  });
  loadRenderer(window, '/');
  return window;
}

function displayBounds(): { bounds: Electron.Rectangle; secondary: boolean } {
  const primary = screen.getPrimaryDisplay();
  const secondary = screen.getAllDisplays().find((display) => display.id !== primary.id);
  if (secondary) return { bounds: secondary.bounds, secondary: true };
  const area = primary.workArea;
  const width = Math.min(1280, area.width - 80);
  const height = Math.min(760, area.height - 80);
  return {
    bounds: {
      x: area.x + Math.round((area.width - width) / 2),
      y: area.y + Math.round((area.height - height) / 2),
      width,
      height,
    },
    secondary: false,
  };
}

function createDisplayWindow(): { window: BrowserWindow; secondary: boolean } {
  const { bounds, secondary } = displayBounds();
  const window = new BrowserWindow({
    ...bounds,
    show: false,
    frame: false,
    fullscreen: secondary,
    autoHideMenuBar: true,
    backgroundColor: '#050b18',
    title: 'Tatami Arena — Tampilan',
    webPreferences: {
      preload,
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  secureWebContents(window);
  window.setMenuBarVisibility(false);
  window.once('ready-to-show', () => {
    window.show();
    if (secondary) window.setFullScreen(true);
  });
  window.on('closed', () => {
    displayWindow = null;
    if (operatorWindow && !operatorWindow.isDestroyed()) {
      operatorWindow.webContents.send('display:closed');
    }
  });
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      window.setFullScreen(!window.isFullScreen());
      event.preventDefault();
    } else if (input.key === 'Escape' && window.isFullScreen()) {
      window.setFullScreen(false);
      event.preventDefault();
    }
  });
  window.webContents.on('did-finish-load', () => {
    if (latestScoreboard != null && !window.isDestroyed()) {
      window.webContents.send('scoreboard:state', latestScoreboard);
    }
  });
  loadRenderer(window, '/display');
  return { window, secondary };
}

function registerIpc(): void {
  // Renderer-to-renderer BroadcastChannel delivery is unreliable for file://
  // pages in packaged Electron (each window can get an opaque origin). Relay
  // the live scoreboard through the main process so the display updates on
  // every operator action, including immediately after it opens.
  ipcMain.on('scoreboard:publish', (event, data: unknown) => {
    if (event.sender !== operatorWindow?.webContents) return;
    latestScoreboard = data;
    if (displayWindow && !displayWindow.isDestroyed()) {
      displayWindow.webContents.send('scoreboard:state', data);
    }
  });

  ipcMain.handle('display:open', () => {
    if (displayWindow && !displayWindow.isDestroyed()) {
      displayWindow.show();
      displayWindow.focus();
      if (latestScoreboard != null) {
        displayWindow.webContents.send('scoreboard:state', latestScoreboard);
      }
      return { open: true, secondary: displayWindow.isFullScreen() };
    }
    const created = createDisplayWindow();
    displayWindow = created.window;
    return { open: true, secondary: created.secondary };
  });

  ipcMain.handle('display:close', () => {
    if (displayWindow && !displayWindow.isDestroyed()) displayWindow.close();
    return { open: false };
  });

  ipcMain.handle('display:status', () => ({
    open: Boolean(displayWindow && !displayWindow.isDestroyed()),
  }));

  ipcMain.handle('app:version', () => app.getVersion());
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  registerIpc();
  operatorWindow = createOperatorWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      operatorWindow = createOperatorWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
