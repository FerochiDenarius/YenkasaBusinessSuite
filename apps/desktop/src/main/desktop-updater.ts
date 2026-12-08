import { app, BrowserWindow, ipcMain } from 'electron';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import updater from 'electron-updater';
import { canonicalJson } from './update-protocol.mjs';
import { randomUUID } from 'node:crypto';
import { createUpdateAttemptTracker } from './update-attempt';
import { createUpdateReportQueue } from './update-report-queue';
import { join, dirname } from 'node:path';
import { rm } from 'node:fs/promises';
import { classifyUpdateFailure } from './update-failure';
import { createUpdateDiagnostics } from './update-diagnostics';
import type { UpdateState } from '../update-types';
import { assertFeedMatches, checkUpdate, verifyDownloadedInstaller, downloadMacPackage } from './update-client';

const { autoUpdater } = updater;

export function registerUpdater(options: {
  loadScreen: (window: BrowserWindow) => Promise<void>;
  beforeInstall: () => Promise<void>;
  recover: () => Promise<void>;
  ownsBackend: () => boolean;
  parent: () => BrowserWindow | undefined;
}) {
  const current = app.getVersion();
  const mac = process.platform === 'darwin' && (process.arch === 'x64' || process.arch === 'arm64');
  const supported = app.isPackaged && (mac || (process.platform === 'win32' && process.arch === 'x64'));
  const target = mac ? { os: 'macos' as const, arch: process.arch === 'arm64' ? 'arm64' as const : 'x64' as const } : undefined;
  let state: UpdateState = { current, phase: 'unavailable' };
  let screen: BrowserWindow | undefined;
  let busy = false;
  let quitting = false;
  let release: Awaited<ReturnType<typeof checkUpdate>> = null;
  let feedInfo: import('electron-updater').UpdateInfo | undefined;

  const diagnosticDirectory = join(app.getPath('userData'), 'logs', 'updates');
  const diagnostics = createUpdateDiagnostics(diagnosticDirectory, current);
  const remoteQueue = supported ? createUpdateReportQueue(diagnosticDirectory) : undefined;
  const attemptTracker = supported ? createUpdateAttemptTracker(diagnosticDirectory) : undefined;
  let attemptId: string = randomUUID();
  function report(event: string, errorCode: string | null = null, target = release?.version ?? null) {
    try {
      return remoteQueue?.enqueue({
        attempt_id: attemptId, current_version: current, target_version: target,
        stage, event, error_code: errorCode,
      });
    } catch {
      // A diagnostic write failure must not interrupt updating or backend recovery.
      console.warn('[updater] diagnostic queue unavailable');
      return false;
    }
  }
  function track(action: () => void) {
    try { action(); } catch { console.warn('[updater] attempt marker unavailable'); }
  }
  let stage = 'startup';
  let lastProgress = -10;
  const record = (event: string, error?: unknown) => diagnostics.record(event, stage, release?.version, error);
  const advance = (next: string) => { stage = next; record('stage_started'); report('stage_started'); };
  record('updater_initialized');
  report('updater_initialized');
  if (!mac) {
  autoUpdater.logger = {
    info: (message: unknown) => record('library_info', message),
    warn: (message: unknown) => record('library_warning', message),
    error: (message: unknown) => record('library_error', message),
    debug: () => {},
  };
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.channel = 'beta';
  }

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

  if (!mac) {
  autoUpdater.on('checking-for-update', () => publish({ phase: 'checking' }));
  autoUpdater.on('download-progress', progress => {
    if (progress.percent >= lastProgress + 10 || progress.percent === 100) {
      lastProgress = progress.percent;
      record('download_progress', String(Math.floor(progress.percent)) + '%');
    }
    if (release) publish({ phase: 'downloading', release, percent: progress.percent });
  });
  autoUpdater.on('update-downloaded', () => {
    record('library_download_completed');
    report('library_download_completed');
    if (release) publish({ phase: 'verifying', release });
  });
  autoUpdater.on('error', error => {
    record('library_error_event', error);
    console.error('[updater] Electron Updater error', error);
    publish({ phase: 'error', message: 'The update could not be completed. Business Suite remains available.' });
  });

  }

  async function check(manual: boolean) {
    if (busy) { if (manual) await show(); return; }
    if (!supported) { if (manual) await show(); return; }
    busy = true;
    release = null;
    feedInfo = undefined;
    diagnostics.begin();
    attemptId = randomUUID();
    advance('check_manifest');
    publish({ phase: 'checking' });
    try {
      if (manual) await show();
      const authenticated = target ? await checkUpdate(current, target) : await checkUpdate(current);
      if (!authenticated) {
        record('no_update');
        report('no_update');
        publish({ phase: 'current' });
        return;
      }
      if (!mac) {
      advance('check_feed');
      const result = await autoUpdater.checkForUpdates();
      if (!result?.isUpdateAvailable) {
        throw new Error('The authenticated release is absent from the Electron Updater feed.');
      }
      assertFeedMatches(authenticated, result.updateInfo);
      feedInfo = result.updateInfo;
      }
      release = authenticated;
      record('update_available');
      report('update_available');
      const displayRelease = { version: authenticated.version, notes: authenticated.notes, size: authenticated.size };
      publish({ phase: 'available', release: displayRelease });
      if (!manual) await show();
    } catch (error) {
      const failure = classifyUpdateFailure(error, stage);
      record('check_failed', error);
      report('check_failed', failure.code);
      record('failure_code', failure.code);
      console.error('[updater] update check failed', error);
      publish({ phase: 'error', message: failure.message });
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
        !supported || busy || !release || (!mac && !feedInfo) || state.phase !== 'available') return;
    busy = true;
    const selected = release;
    const displayRelease = { version: selected.version, notes: selected.notes, size: selected.size };
    let backendPreparationStarted = false;
    let macPackage: string | undefined;
    let macHandoff = false;
    track(() => attemptTracker?.save({ id: attemptId, target: selected.version }));
    try {
      publish({ phase: 'downloading', release: displayRelease, percent: 0 });
      lastProgress = -10;
      advance('download');
      const downloaded = mac ? [await downloadMacPackage(current, selected, join(app.getPath('userData'), 'update-packages'), percent => publish({ phase: 'downloading', release: displayRelease, percent }))] : await autoUpdater.downloadUpdate();
      if (mac) macPackage = downloaded[0];
      advance('locate_installer');
      publish({ phase: 'verifying', release: displayRelease });
      const installer = downloaded.find(path => mac ? /\.pkg$/.test(path) : /\.exe$/i.test(path));
      if (!installer) throw new Error('The updater did not return an installer.');
      advance('reconfirm_manifest');
      const confirmed = target ? await checkUpdate(current, target) : await checkUpdate(current);
      if (!confirmed || canonicalJson(confirmed) !== canonicalJson(selected)) {
        throw new Error('The authenticated release changed during download.');
      }
      if (!mac && feedInfo) assertFeedMatches(confirmed, feedInfo);
      advance('verify_installer_hashes');
      await verifyDownloadedInstaller(installer, confirmed);
      record('installer_hashes_verified');
      report('installer_hashes_verified');
      publish({ phase: 'installing', release: displayRelease });
      backendPreparationStarted = true;
      advance('backend_shutdown');
      await options.beforeInstall();
      quitting = true;
      advance('installer_handoff');
      if (mac) {
        await promisify(execFile)('/usr/bin/open', ['-a', '/System/Library/CoreServices/Installer.app', installer], { timeout: 15000 });
        macHandoff = true;
        record('handoff_requested');
        report('handoff_requested');
        app.quit();
        return;
      }
      let handoffError: Error | undefined;
      const captureHandoffError = (error: Error) => {
        handoffError = error;
      };

      autoUpdater.once('error', captureHandoffError);
      try {
        autoUpdater.quitAndInstall(false, true);
      } finally {
        autoUpdater.removeListener('error', captureHandoffError);
      }
      if (handoffError) throw handoffError;
      record('handoff_requested');
      report('handoff_requested');
    } catch (error) {
      if (macPackage && !macHandoff) {
        const directory = dirname(macPackage);
        const cache = join(app.getPath('userData'), 'update-packages');
        if (dirname(directory) === cache && /^pkg-[A-Za-z0-9]+$/.test(directory.slice(cache.length + 1))) {
          try { await rm(directory, { recursive: true, force: true }); }
          catch { console.warn('[updater] package cleanup failed'); }
        }
      }
      track(() => attemptTracker?.clear());
      const failure = classifyUpdateFailure(error, stage);
      record('installation_failed', error);
      report('installation_failed', failure.code);
      record('failure_code', failure.code);
      quitting = false;
      console.error('[updater] installation failed', error);
      let recoveryFailed = false;
      if (backendPreparationStarted && options.ownsBackend()) {
        try {
          advance('backend_recovery');
          await options.recover();
          record('backend_recovered');
          report('backend_recovered');
        } catch (recoveryError) {
          recoveryFailed = true;
          record('backend_recovery_failed', recoveryError);
          report('backend_recovery_failed', 'BACKEND_FAILURE');
          record('failure_code', 'BACKEND_FAILURE');
          console.error('[updater] backend recovery failed', recoveryError);
        }
      }
      publish({ phase: 'error', release: displayRelease, message: recoveryFailed ? 'The update failed and the local service could not restart. Reopen Business Suite.' : failure.message });
      busy = false;
    }
  });
  return {
    check: () => check(true),
    async startup() {
      if (!supported) return;
      track(() => {
        const pending = attemptTracker?.read();
        if (!pending) return;
        attemptId = pending.id;
        stage = 'restart_health';
        const event = current === pending.target ? 'restart_confirmed' : 'interrupted';
        if (report(event, null, pending.target)) attemptTracker?.clear();
      });
      await check(false);
    },
  };
}
