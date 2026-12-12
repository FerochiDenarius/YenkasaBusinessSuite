const { app, BrowserWindow, Menu, session } = require('electron');
const { mkdirSync, realpathSync } = require('node:fs');
const { dirname, join, relative, sep } = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');

const title = 'Yenkasa Business Suite · Beverage Manufacturing Demo';
const entry = realpathSync(process.argv[process.argv.length - 1]);
const dist = dirname(entry);
const icon = join(__dirname, '../assets/branding/yenkasa-africa-emblem.png');
const profile = join(app.getPath('appData'), 'YenkasaBusinessSuite-BeverageDemo');

mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);
app.setName(title);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  void app.whenReady().then(async () => {
    const demoSession = session.fromPartition('persist:beverage-demo');
    demoSession.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
      const url = new URL(details.url);
      if (url.protocol === 'file:') {
        const asset = relative(dist, fileURLToPath(url));
        callback({ cancel: asset === '..' || asset.startsWith(`..${sep}`) });
      } else {
        callback({ cancel: url.protocol !== 'data:' && url.protocol !== 'blob:' });
      }
    });
    demoSession.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
    demoSession.setPermissionCheckHandler(() => false);

    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
      { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
      { role: 'windowMenu' },
    ]));
    if (process.platform === 'darwin') app.dock?.setIcon(icon);

    const window = new BrowserWindow({
      title,
      width: 1586,
      height: 992,
      minWidth: 1100,
      minHeight: 720,
      backgroundColor: '#f8fafc',
      icon,
      webPreferences: {
        session: demoSession,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    window.on('page-title-updated', event => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event, url) => {
      if (url.split('#')[0] !== pathToFileURL(entry).href) event.preventDefault();
    });
    await window.loadFile(entry, { hash: '/dashboard' });
  }).catch(error => {
    console.error('[beverage-demo]', error);
    app.exit(1);
  });
}

app.on('window-all-closed', () => app.quit());
