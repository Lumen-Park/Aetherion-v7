const path = require('path');
const {
  app,
  BrowserWindow,
  Menu,
  ipcMain,
  nativeTheme,
  screen,
  shell,
} = require('electron');
const {
  DEFAULT_SERVER,
  cleanAddress,
  isRunning,
  readSettings,
  saveSettings,
} = require('./server');

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const OFFLINE_PAGE = path.join(__dirname, 'offline.html');

let window;
let server = DEFAULT_SERVER;

const isServerPage = (url) => url === server || url.startsWith(`${server}/`);

// --- pages ---------------------------------------------------------------
async function open() {
  if (!(await isRunning(server))) return window?.loadFile(OFFLINE_PAGE);
  return window?.loadURL(server).catch(() => window?.loadFile(OFFLINE_PAGE));
}

function openOutside(url) {
  if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
}

// --- window --------------------------------------------------------------
function lastPosition() {
  const { bounds } = readSettings(settingsFile());
  if (!bounds) return { width: 1320, height: 860 };
  // the monitor it was on may be gone
  const { workArea } = screen.getDisplayMatching(bounds);
  const visible =
    bounds.x < workArea.x + workArea.width - 80 &&
    bounds.x + bounds.width > workArea.x + 80 &&
    bounds.y >= workArea.y - 10 &&
    bounds.y < workArea.y + workArea.height - 80;
  return visible ? bounds : { width: bounds.width, height: bounds.height };
}

function createWindow() {
  window = new BrowserWindow({
    ...lastPosition(),
    minWidth: 420,
    minHeight: 560,
    title: 'Asch',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a1628' : '#ffffff',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      sandbox: true,
      spellcheck: false, // downloads its word lists from Google
    },
  });
  const { webContents } = window;

  window.once('ready-to-show', () => window.show());
  window.on('close', () => {
    saveSettings(settingsFile(), { bounds: window.getNormalBounds() });
  });
  window.on('closed', () => {
    window = null;
  });

  // links to other sites belong in the real browser
  webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (event, url) => {
    if (isServerPage(url)) return;
    event.preventDefault();
    openOutside(url);
  });
  webContents.on('render-process-gone', open);

  // voice input needs the microphone, copy buttons the clipboard
  const allowed = ['media', 'notifications', 'clipboard-sanitized-write'];
  webContents.session.setPermissionRequestHandler((contents, name, answer) =>
    answer(allowed.includes(name) && isServerPage(contents.getURL())),
  );

  open();
}

// --- the "can't connect" page --------------------------------------------
const fromOfflinePage = (event) => event.senderFrame?.url.startsWith('file:');

ipcMain.handle('server:get', (event) => fromOfflinePage(event) && server);
ipcMain.handle('server:connect', async (event, address) => {
  if (!fromOfflinePage(event)) return 'Not allowed';
  let wanted;
  try {
    wanted = cleanAddress(address);
  } catch {
    return "That doesn't look like an address. Try localhost:8000";
  }
  if (!(await isRunning(wanted))) return `Nothing answers at ${wanted}`;
  server = wanted;
  saveSettings(settingsFile(), { server });
  open();
  return '';
});

// --- menu ----------------------------------------------------------------
function buildMenu() {
  const isMac = process.platform === 'darwin';
  return Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Change server',
          click: () => window?.loadFile(OFFLINE_PAGE, { hash: 'change' }),
        },
        {
          label: 'Open in browser',
          click: () => shell.openExternal(server),
        },
        { type: 'separator' },
        { role: isMac ? 'close' : 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: open },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ]);
}

// --- start ---------------------------------------------------------------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app.whenReady().then(() => {
    const saved =
      process.env.ASCH_SERVER || readSettings(settingsFile()).server;
    try {
      if (saved) server = cleanAddress(saved);
    } catch {
      console.error(`Ignoring a broken server address: ${saved}`);
    }
    Menu.setApplicationMenu(buildMenu());
    createWindow();
    app.on('activate', () => {
      if (!window) createWindow();
    });
  });
}
