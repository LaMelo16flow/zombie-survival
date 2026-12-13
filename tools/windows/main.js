// The Last Breath for Windows: a small Electron window around the browser game.
// The game files are served from app://game/ so ES modules load like on the web.
// Saves use the page's localStorage, which Electron keeps on disk in %APPDATA%\The Last Breath.
const { app, BrowserWindow, protocol, net, Menu, shell, session } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const GAME = path.join(__dirname, 'game');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.setName('The Last Breath');
app.commandLine.appendSwitch('force_high_performance_gpu');   // on laptops with two graphics chips, run on the faster one
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');   // music, voices and sound start without waiting for a click           // older built-in graphics still get WebGL acceleration

app.whenReady().then(async () => {
  // drop cached files from any older copy of the game (saves and settings are kept)
  await session.defaultSession.clearCache().catch(() => {});
  await session.defaultSession.clearStorageData({ storages: ['serviceworkers', 'cachestorage', 'shadercache'] }).catch(() => {});
  protocol.handle('app', req => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.normalize(path.join(GAME, rel));
    if (!file.startsWith(GAME)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({
    width: 1280, height: 720, minWidth: 800, minHeight: 450, backgroundColor: '#000000',
    title: 'The Last Breath', icon: path.join(GAME, 'icons', 'icon-512.png'), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  // Links to other sites open in the normal browser, not inside the game window.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type === 'keyDown' && i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.loadURL('app://game/index.html');
});
app.on('window-all-closed', () => app.quit());
