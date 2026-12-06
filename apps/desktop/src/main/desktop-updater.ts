import { app, BrowserWindow, ipcMain } from 'electron';
import updater from 'electron-updater';
import { canonicalJson } from './update-protocol.mjs';
import { join } from 'node:path';
import type { UpdateState } from '../update-types';
import { assertFeedMatches, checkUpdate, verifyDownloadedInstaller } from './update-client';

const { autoUpdater } = updater;

export function registerUpdater(options: {
  loadScreen: (window: BrowserWindow) => Promise<void>;
  beforeInstall: () => Promise<void>;
  recover: () => Promise<void>;
  parent: () => BrowserWindow | undefined;
}) {
  const current = app.getVersion();
  const supported = app.isPackaged && process.platform === 'win32' && process.arch === 'x64';
  let state: UpdateState = { current, phase: 'unavailable' };
  let screen: BrowserWindow | undefined;
  let busy = false;
  let quitting = false;
  let release: Awaited<ReturnType<typeof checkUpdate>> = null;
  let feedInfo: import('electron-updater').UpdateInfo | undefined;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.channel = 'beta';

  const publish = (next: Omit<UpdateState, 'current'>) => {
    state = { current, ...next };
    screen?.webContents.send('updates:state', state);
  };
  async function show() {
    if (screen) { screen.focus(); return; }
    const parent = options.parent();
    screen = new BrowserWindow({
      title: 'Yenkasa Business Suite Updates', width: 920, height: 670,
      minWidth: 680, minHeight: 530, parent, modal: Boolean(parent), autoHideMenuBar: true,
      webPreferences: { preload: join(__dirname, '../preload/index.mjs'), contextIsolation: true, nodeIntegration: false, sandbox: false },
    });
    screen.removeMenu();
    screen.on('close', event => {
      if (!quitting && ['downloading', 'verifying', 'installing'].includes(state.phase)) event.preventDefault();
    });
    screen.on('closed', () => { screen = undefined; });
    await options.loadScreen(screen);
  }

  autoUpdater.on('checking-for-update', () => publish({ phase: 'checking' }));
  autoUpdater.on('download-progress', progress => {
    if (release) publish({ phase: 'downloading', release, percent: progress.percent });
  });
  autoUpdater.on('update-downloaded', () => {
    if (release) publish({ phase: 'verifying', release });
  });
  autoUpdater.on('error', error => {
    console.error('[updater] Electron Updater error', error);
    publish({ phase: 'error', message: 'The update could not be completed. Business Suite remains available.' });
  });

  async function check(manual: boolean) {
    if (busy) { if (manual) await show(); return; }
    if (!supported) { if (manual) await show(); return; }
    busy = true;
    release = null;
    feedInfo = undefined;
    publish({ phase: 'checking' });
    try {
      if (manual) await show();
      const authenticated = await checkUpdate(current);
      if (!authenticated) {
        publish({ phase: 'current' });
        return;
      }
      const result = await autoUpdater.checkForUpdates();
      if (!result?.isUpdateAvailable) {
        throw new Error('The authenticated release is absent from the Electron Updater feed.');
      }
      assertFeedMatches(authenticated, result.updateInfo);
      release = authenticated;
      feedInfo = result.updateInfo;
      const displayRelease = { version: authenticated.version, notes: authenticated.notes, size: authenticated.size };
      publish({ phase: 'available', release: displayRelease });
      if (!manual) await show();
    } catch (error) {
      console.error('[updater] update check failed', error);
      publish({ phase: 'error', message: 'The update check could not be completed. Business Suite remains available.' });
    } finally {
      busy = false;
    }
  }
  ipcMain.handle('updates:state', event => {
    if (event.sender === screen?.webContents && event.senderFrame === screen.webContents.mainFrame) return state;
    return null;
  });
  ipcMain.handle('updates:retry', event => {
    if (event.sender === screen?.webContents && event.senderFrame === screen.webContents.mainFrame) return check(true);
  });
  ipcMain.handle('updates:install', async event => {
    if (event.sender !== screen?.webContents || event.senderFrame !== screen.webContents.mainFrame ||
        !supported || busy || !release || !feedInfo || state.phase !== 'available') return;
    busy = true;
    const selected = release;
    const displayRelease = { version: selected.version, notes: selected.notes, size: selected.size };
    let backendPreparationStarted = false;
    try {
      publish({ phase: 'downloading', release: displayRelease, percent: 0 });
      const downloaded = await autoUpdater.downloadUpdate();
      publish({ phase: 'verifying', release: displayRelease });
      const installer = downloaded.find(path => /\.exe$/i.test(path));
      if (!installer) throw new Error('Electron Updater did not return a Windows installer.');
      const confirmed = await checkUpdate(current);
      if (!confirmed || canonicalJson(confirmed) !== canonicalJson(selected)) {
        throw new Error('The authenticated release changed during download.');
      }
      assertFeedMatches(confirmed, feedInfo);
      await verifyDownloadedInstaller(installer, confirmed);
      publish({ phase: 'installing', release: displayRelease });
      backendPreparationStarted = true;
      await options.beforeInstall();
      quitting = true;
      autoUpdater.quitAndInstall(false, true);
    } catch (error) {
      console.error('[updater] installation failed', error);
      if (backendPreparationStarted) {
        try {
          await options.recover();
        } catch (recoveryError) {
          console.error('[updater] backend recovery failed', recoveryError);
        }
      }
      publish({ phase: 'error', release: displayRelease, message: 'Installation failed. Business Suite remains available; check again to retry.' });
      busy = false;
    }
  });
  return {
    check: () => check(true),
    async startup() {
      if (!supported) return;
      await check(false);
    },
  };
}
