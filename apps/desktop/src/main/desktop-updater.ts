import { app, BrowserWindow, ipcMain } from 'electron';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { UpdateState } from '../update-types';
import { checkUpdate, downloadUpdate } from './update-client';

export function registerUpdater(options: {
  cache: string;
  loadScreen: (window: BrowserWindow) => Promise<void>;
  beforeInstall: () => Promise<void>;
  recover: () => Promise<void>;
  parent: () => BrowserWindow | undefined;
}) {
  const current = app.getVersion();
  const metadata = JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8')) as { yenkasaStagingUpdater?: boolean };
  const supported = app.isPackaged && metadata.yenkasaStagingUpdater === true &&
    process.platform === 'win32' && process.arch === 'x64';
  let state: UpdateState = { current, phase: 'unavailable' };
  let screen: BrowserWindow | undefined;
  let busy = false;
  let quitting = false;
  let release: Awaited<ReturnType<typeof checkUpdate>>;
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
  async function check(manual: boolean) {
    if (busy) { if (manual) await show(); return; }
    if (!supported) { if (manual) await show(); return; }
    busy = true;
    release = null;
    publish({ phase: 'checking' });
    try {
      if (manual) await show();
      release = await checkUpdate(current);
      publish(release ? { phase: 'available', release } : { phase: 'current' });
      if (release && !manual) await show();
    } catch {
      publish({ phase: 'error', message: 'The update check could not be completed. Please try again.' });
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
        !supported || busy || !release || state.phase !== 'available') return;
    busy = true;
    const selected = release;
    const logPath = join(options.cache, 'install.log');
    let backendStopping = false;
    try {
      publish({ phase: 'downloading', release: selected, percent: 0 });
      const installer = await downloadUpdate(current, selected, options.cache,
        percent => publish({ phase: 'downloading', release: selected, percent }),
        () => publish({ phase: 'verifying', release: selected }));
      await appendFile(logPath, `${new Date().toISOString()} Verified v${selected.version}. Preparing installer handoff.\n`);
      publish({ phase: 'installing', release: selected });
      backendStopping = true;
      await options.beforeInstall();
      // Keep the restart in the original user's session after the elevated installer exits.
      const command = `
        $restart = $false
        function Write-UpdateLog($message) {
          Add-Content -LiteralPath $env:YENKASA_INSTALL_LOG -Value ("$(Get-Date -Format o) $message")
        }
        try {
          Write-UpdateLog "Waiting for the application to close."

          $desktop = Get-Process -Id ([int]$env:YENKASA_DESKTOP_PID) -ErrorAction SilentlyContinue
          if ($desktop -and -not $desktop.WaitForExit(30000)) { throw "The desktop did not exit within 30 seconds." }
          $restart = $true
          Write-UpdateLog "Requesting administrator approval for the installer."
          $installer = Start-Process -FilePath $env:YENKASA_VERIFIED_INSTALLER -WorkingDirectory $env:YENKASA_INSTALL_WORKDIR -ArgumentList '/S' -Verb RunAs -Wait -PassThru -ErrorAction Stop
          Write-UpdateLog "Installer exited with code $($installer.ExitCode)."
          if ($installer.ExitCode -eq 5) { $restart = $false }
          if ($installer.ExitCode -ne 0) { throw "Installer exited with code $($installer.ExitCode). See yenkasa-staging-upgrade.log in the installation parent directory." }
        } catch {
          Write-UpdateLog $_.Exception.Message
          Add-Type -AssemblyName System.Windows.Forms
          [void][System.Windows.Forms.MessageBox]::Show("The update could not be installed. $($_.Exception.Message)", "Yenkasa Business Suite")
        } finally {
          if ($restart -and (Test-Path -LiteralPath $env:YENKASA_RESTART_EXE)) { Start-Process -FilePath $env:YENKASA_RESTART_EXE }
        }
      `;
      const shell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const child = spawn(shell, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], {
        cwd: installer.directory, detached: true, stdio: 'ignore', windowsHide: true,
        env: { ...process.env, YENKASA_VERIFIED_INSTALLER: installer.path, YENKASA_RESTART_EXE: process.execPath, YENKASA_DESKTOP_PID: String(process.pid), YENKASA_INSTALL_LOG: logPath, YENKASA_INSTALL_WORKDIR: installer.directory },
      });
      await new Promise<void>((resolve, reject) => {
        child.once('spawn', resolve);
        child.once('error', reject);
      });
      child.unref();
      quitting = true;
      app.quit();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown installer error.';
      await appendFile(logPath, `${new Date().toISOString()} ${message}\n`).catch(() => {});
      if (backendStopping) await options.recover().catch(() => {});
      publish({ phase: 'error', message: `Installation could not start. ${message} Check again to retry.` });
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
