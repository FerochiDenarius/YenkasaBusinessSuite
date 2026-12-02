import { app, BrowserWindow, dialog, ipcMain, safeStorage, Menu, net } from 'electron';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { IndustryPackageManager, type PackageTransferSnapshot } from './industry-package-manager';
import { industryPackageCatalog, type IndustryId } from '@yenkasa/industry-registry';
import { WorkspaceManager } from './workspace-manager';

let localApi: ChildProcess | undefined;
let localApiPort = 8765;
let industryPackages: IndustryPackageManager | undefined;

type CloudConfigInput = {
  projectUrl: string;
  projectRef: string;
  databaseHost: string;
  databasePort: number;
  databaseName: string;
  databaseUser: string;
  databasePassword?: string;
};

type StoredCloudConfig = {
  projectUrl: string;
  projectRef: string;
  databaseHost: string;
  databasePort: number;
  databaseName: string;
  databaseUser: string;
  encryptedPassword: string;
};

type LegacyStoredCloudConfig = Partial<StoredCloudConfig> & { databaseUrl?: string };

function cloudConfigPath(): string {
  const workspace = workspaces?.active();
  return join(workspace ? workspaces.path(workspace) : join(suiteDataPath, 'launcher'), 'cloud-database-config.json');
}

async function readStoredCloudConfig(): Promise<StoredCloudConfig | null> {
  try {
    const raw = JSON.parse(await readFile(cloudConfigPath(), 'utf8')) as LegacyStoredCloudConfig;
    if (raw.databaseHost && raw.databaseUser && raw.databaseName && raw.encryptedPassword) {
      return {
        projectUrl: raw.projectUrl ?? '',
        projectRef: raw.projectRef ?? '',
        databaseHost: raw.databaseHost,
        databasePort: Number(raw.databasePort ?? 5432),
        databaseName: raw.databaseName,
        databaseUser: raw.databaseUser,
        encryptedPassword: raw.encryptedPassword,
      };
    }
    if (!raw.databaseUrl || !raw.encryptedPassword) return null;
    const parsed = new URL(raw.databaseUrl.replace('postgresql+psycopg://', 'postgresql://'));
    return {
      projectUrl: raw.projectUrl ?? '',
      projectRef: raw.projectRef ?? '',
      databaseHost: parsed.hostname,
      databasePort: Number(parsed.port || 6543),
      databaseName: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
      databaseUser: decodeURIComponent(parsed.username),
      encryptedPassword: raw.encryptedPassword,
    };
  } catch {
    return null;
  }
}

async function decryptCloudPassword(config: StoredCloudConfig | null): Promise<string> {
  if (!config?.encryptedPassword || !safeStorage.isEncryptionAvailable()) return '';
  try {
    return safeStorage.decryptString(Buffer.from(config.encryptedPassword, 'base64'));
  } catch {
    return '';
  }
}

async function cloudApiRequest(path: string, payload: CloudConfigInput, testOnly = false) {
  const response = await fetch(`http://127.0.0.1:${localApiPort}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(testOnly ? { 'X-Cloud-Test': 'true' } : {}),
    },
    body: JSON.stringify(payload),
  });
  const body = (await response.json().catch(() => ({}))) as { detail?: string; message?: string; error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message ?? body.detail ?? body.message ?? 'Supabase connection failed.');
  return body;
}

async function testCloudConfig(input: CloudConfigInput) {
  const current = await readStoredCloudConfig();
  const password = input.databasePassword?.trim() || await decryptCloudPassword(current);
  return cloudApiRequest('/api/cloud/test', { ...input, databasePassword: password }, true);
}

ipcMain.handle('cloud:get-config', async () => {
  const config = await readStoredCloudConfig();
  return {
    projectUrl: config?.projectUrl ?? '',
    projectRef: config?.projectRef ?? '',
    databaseHost: config?.databaseHost ?? '',
    databasePort: config?.databasePort ?? 5432,
    databaseName: config?.databaseName ?? '',
    databaseUser: config?.databaseUser ?? '',
    passwordConfigured: Boolean(config?.encryptedPassword),
  };
});

ipcMain.handle('cloud:test-config', async (_event, input: CloudConfigInput) => {
  await testCloudConfig(input);
  return { ok: true };
});

ipcMain.handle('cloud:save-config', async (_event, input: CloudConfigInput) => {
  const current = await readStoredCloudConfig();
  await testCloudConfig(input);
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('The operating-system credential store is unavailable on this device.');
  }
  const password = input.databasePassword?.trim() || await decryptCloudPassword(current);
  if (!password) throw new Error('Database password is required.');
  const stored: StoredCloudConfig = {
    projectUrl: input.projectUrl.trim(),
    projectRef: input.projectRef.trim(),
    databaseHost: input.databaseHost.trim(),
    databasePort: Number(input.databasePort),
    databaseName: input.databaseName.trim(),
    databaseUser: input.databaseUser.trim(),
    encryptedPassword: safeStorage.encryptString(password).toString('base64'),
  };
  const configPath = cloudConfigPath();
  await mkdir(join(configPath, '..'), { recursive: true });
  const temporaryPath = `${configPath}.tmp`;
  await writeFile(temporaryPath, JSON.stringify(stored, null, 2), { encoding: 'utf8', mode: 0o600 });
  await chmod(temporaryPath, 0o600);
  await rename(temporaryPath, configPath);
  await chmod(cloudConfigPath(), 0o600);
  await restartLocalApi();
  return { ok: true, passwordConfigured: true };
});

ipcMain.handle('desktop:print', async (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) return false;
  if (!window.isVisible()) window.show();
  window.focus();
  return new Promise<boolean>((resolve) => {
    try {
      window.webContents.print(
        { silent: false, printBackground: true },
        (success) => resolve(success),
      );
    } catch (error) {
      console.error('[print] failed to open system print dialog', error instanceof Error ? error.message : 'unknown error');
      resolve(false);
    }
  });
});

ipcMain.handle(
  'desktop:export-pdf',
  async (event, requestedPath?: string, requestedPageSize?: string) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window) return null;
    let filePath = requestedPath;
    if (!filePath) {
      const result = await dialog.showSaveDialog(window, {
        title: 'Save document as PDF',
        defaultPath: 'Yenkasa-Invoice.pdf',
        filters: [{ name: 'PDF document', extensions: ['pdf'] }],
      });
      if (result.canceled || !result.filePath) return null;
      filePath = result.filePath;
    }
    const pdf = await window.webContents.printToPDF({
      printBackground: true,
      pageSize: requestedPageSize?.startsWith('A5')
        ? 'A5'
        : requestedPageSize?.startsWith('Letter')
          ? 'Letter'
          : requestedPageSize?.startsWith('80 mm')
            ? { width: 80000, height: 200000 }
            : 'A4',
      margins: { marginType: 'none' },
    });
    await writeFile(filePath, pdf);
    return filePath;
  },
);

ipcMain.handle('school:pick-logo', async (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) return null;
  const result = await dialog.showOpenDialog(window, {
    title: 'Choose school logo',
    properties: ['openFile'],
    filters: [{ name: 'School logo', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const filePath = result.filePaths[0];
  const file = await readFile(filePath);
  if (file.byteLength > 2 * 1024 * 1024) throw new Error('School logo must not exceed 2 MB.');
  const extension = filePath.split('.').pop()?.toLowerCase();
  const mime = extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg';
  return { fileName: filePath.split(/[\\/]/).pop() ?? 'school-logo', size: file.byteLength, dataUrl: `data:${mime};base64,${file.toString('base64')}` };
});

ipcMain.handle('industry:available', async () => {
  if (!industryPackages) throw new Error('Industry package service is not ready.');
  return industryPackages.availablePackages();
});
ipcMain.handle('industry:installed', async () => industryPackages?.installedPackages() ?? []);
ipcMain.handle('industry:installation-details', async (_event, industryId: IndustryId) => {
  if (!industryPackages) throw new Error('Industry package service is not ready.');
  return industryPackages.installationDetails(industryId);
});
ipcMain.handle('industry:download', async (_event, industryId: IndustryId) => {
  if (!industryPackages) throw new Error('Industry package service is not ready.');
  return industryPackages.beginDownload(industryId);
});
ipcMain.handle('industry:pause-download', async () => industryPackages?.pauseDownload());
ipcMain.handle('industry:resume-download', async () => industryPackages?.resumeDownload());
ipcMain.handle('industry:retry-download', async () => industryPackages?.retryDownload());
ipcMain.handle('industry:cancel-download', async () => industryPackages?.cancelDownload());
ipcMain.handle('industry:install', async (event, industryId: IndustryId) => {
  if (!industryPackages) throw new Error('Industry package service is not ready.');
  return industryPackages.installDownloadedPackage(industryId, (step, percent) => {
    event.sender.send('industry:install-progress', { industryId, step, percent });
  });
});
ipcMain.handle('industry:launch-installed', async (event, industryId: IndustryId) => {
  if (workspaces.active()?.industryId !== industryId) throw new Error('Open this industry workspace before launching its application.');
  const installed = await industryPackages?.installedPackages();
  const entry = installed?.find((item) => item.industryId === industryId);
  if (!entry) throw new Error(`No installed package is registered for ${industryId}.`);
  await writeFile(join(app.getPath('userData'), 'active-industry.json'), JSON.stringify({ industryId, version: entry.version }, null, 2), { mode: 0o600 });
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) throw new Error('The application window is unavailable.');
  await window.loadFile(entry.entryPoint);
  return true;
});
ipcMain.handle('workspace:current', () => {
  const active = workspaces.active();
  return active ? { ...active, databaseConfigured: existsSync(join(app.getPath('userData'), 'active-industry.json')) } : null;
});
ipcMain.handle('workspace:list', () => workspaces.list());
ipcMain.handle('workspace:open', async (_event, industryId: IndustryId) => switchOrganizationWorkspace(industryId));
ipcMain.handle('industry:rollback', async (event, industryId: IndustryId) => {
  if (workspaces.active()?.industryId !== industryId) throw new Error('Open this industry workspace before changing its package version.');
  if (!industryPackages) throw new Error('Industry package service is not ready.');
  const previous = await industryPackages.rollbackInstalledPackage(industryId);
  await writeFile(join(app.getPath('userData'), 'active-industry.json'), JSON.stringify({ industryId, version: previous.version }, null, 2), { mode: 0o600 });
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) throw new Error('The application window is unavailable.');
  await window.loadFile(previous.entryPoint);
  return previous;
});

async function findAvailableLocalApiPort(): Promise<number> {
  const candidates = [...new Set([localApiPort, 8765, 18765, 0])];
  for (const candidate of candidates) {
    const availablePort = await new Promise<number | null>((resolve) => {
      const probe = createServer();
      probe.once('error', () => resolve(null));
      probe.listen({ host: '127.0.0.1', port: candidate }, () => {
        const address = probe.address();
        const port = typeof address === 'object' && address ? address.port : null;
        probe.close(() => resolve(port));
      });
    });
    if (availablePort !== null) return availablePort;
  }
  throw new Error('No local port is available for the Yenkasa backend.');
}

async function startLocalApi(reusePort = false): Promise<void> {
  if (!reusePort) {
    localApiPort = await findAvailableLocalApiPort();
  }
  process.env.LOCAL_API_PORT = String(localApiPort);
  const isPackaged = app.isPackaged;
  const servicePath = isPackaged
    ? join(process.resourcesPath, 'local-api')
    : join(__dirname, '../../../..', 'services/local-api');
  const developmentPython = join(servicePath, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const python = isPackaged
    ? join(servicePath, process.platform === 'win32' ? 'local-api.exe' : 'local-api')
    : (process.env.PYTHON ??
  (existsSync(developmentPython)
  ? developmentPython
  : (process.platform === 'win32' ? 'python' : 'python3')));
  const args = isPackaged
    ? []
    : [
        '-m',
        'uvicorn',
        'app.main:app',
        '--host',
        '127.0.0.1',
        '--port',
        String(localApiPort),
      ];

  if (isPackaged && !existsSync(python)) return;
  localApi = spawn(python, args, {
    cwd: servicePath,
    env: {
      ...process.env,
      // Never inherit another workspace's operational database or sync target.
      DATABASE_URL: '', CLOUD_DATABASE_URL: '', SYNC_BACKEND_URL: '',
      SUPABASE_URL: '', SUPABASE_PROJECT_REF: '', SUPABASE_PUBLISHABLE_KEY: '', SUPABASE_ANON_KEY: '', SUPABASE_SERVICE_ROLE_KEY: '',
      LOCAL_DATABASE_URL: '',
      YENKASA_WORKSPACE_ID: workspaces.active()?.id ?? '',
      YENKASA_WORKSPACE_INDUSTRY: workspaces.active()?.industryId ?? '',
      APP_ENV: isPackaged ? 'production' : (process.env.APP_ENV ?? 'development'),
      DEVICE_ACTIVATION_REQUIRED: isPackaged
        ? 'true'
        : (process.env.DEVICE_ACTIVATION_REQUIRED ?? 'true'),
      LOCAL_API_HOST: '127.0.0.1',
      LOCAL_API_PORT: String(localApiPort),
      ...cloudEnvironment(),
      ...telemetryEnvironment(),
      YENKASA_DATA_DIR: join(workspaces.active() ? workspaces.path(workspaces.active()!) : join(suiteDataPath, 'launcher'), 'data'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  localApi.on('error', (error) =>
    console.error('[local-api] failed to start', error.message),
  );
  localApi.stdout?.on('data', (chunk) =>
    console.log(`[local-api] ${String(chunk).trim()}`),
  );
  localApi.stderr?.on('data', (chunk) =>
    console.error(`[local-api] ${String(chunk).trim()}`),
  );
}

function cloudEnvironment(): Record<string, string> {
  // The encrypted file is decrypted only in Electron's trusted main process.
  // The resulting value is passed to the loopback backend, never to React.
  // Startup is synchronous here so the child receives the value before spawn.
  try {
    const config = JSON.parse(readFileSync(cloudConfigPath(), 'utf8')) as StoredCloudConfig;
    if (!config) return {};
    const password = decryptCloudPasswordSync(config);
    if (!password) return {};
    const parsed = new URL('postgresql://localhost');
    parsed.username = config.databaseUser;
    parsed.password = password;
    parsed.hostname = config.databaseHost;
    parsed.port = String(config.databasePort);
    parsed.pathname = `/${config.databaseName}`;
    parsed.searchParams.set('sslmode', 'require');
    return {
      SUPABASE_URL: config.projectUrl,
      SUPABASE_PROJECT_REF: config.projectRef,
      CLOUD_DATABASE_URL: parsed.toString().replace('postgresql://', 'postgresql+psycopg://'),
    };
  } catch {
    return {};
  }
}

function telemetryEnvironment(): Record<string, string> {
  const inheritedUrl = process.env.YENKASA_TELEMETRY_API_URL?.trim() ?? '';
  const inheritedToken = process.env.YENKASA_TELEMETRY_ENROLLMENT_TOKEN?.trim() ?? '';
  if (inheritedUrl) return {
    YENKASA_TELEMETRY_API_URL: inheritedUrl,
    YENKASA_TELEMETRY_ENROLLMENT_TOKEN: inheritedToken,
  };
  const candidates = [
    join(suiteDataPath, 'telemetry-client.json'),
    ...(app.isPackaged ? [join(process.resourcesPath, 'telemetry-client.json')] : []),
  ];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(readFileSync(candidate, 'utf8')) as { apiUrl?: string; enrollmentToken?: string };
      const apiUrl = parsed.apiUrl?.trim() ?? '';
      if (!apiUrl.startsWith('https://')) continue;
      return {
        YENKASA_TELEMETRY_API_URL: apiUrl,
        YENKASA_TELEMETRY_ENROLLMENT_TOKEN: parsed.enrollmentToken?.trim() ?? '',
      };
    } catch { /* try the next trusted local configuration source */ }
  }
  return {};
}

function decryptCloudPasswordSync(config: StoredCloudConfig | null): string {
  if (!config?.encryptedPassword || !safeStorage.isEncryptionAvailable()) return '';
  try {
    return safeStorage.decryptString(Buffer.from(config.encryptedPassword, 'base64'));
  } catch {
    return '';
  }
}

async function stopLocalApi(): Promise<void> {
  if (localApi && localApi.exitCode === null && localApi.signalCode === null) {
    const processToStop = localApi;
    await new Promise<void>((resolve, reject) => {
      const force = setTimeout(() => processToStop.kill('SIGKILL'), 5000);
      const timeout = setTimeout(() => reject(new Error('The previous workspace backend did not stop. Workspace switch cancelled.')), 10000);
      processToStop.once('exit', () => {
        clearTimeout(force); clearTimeout(timeout);
        resolve();
      });
      processToStop.kill();
    });
  }
  localApi = undefined;
}

async function restartLocalApi(): Promise<void> {
  await stopLocalApi();
  await startLocalApi(true);
  await waitForLocalApiReady();
}

async function waitForLocalApiReady(timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(
        `http://127.0.0.1:${localApiPort}/health`
      );

      if (response.ok) {
        const health = await response.json() as {
          workspaceId?: string;
          industryId?: string;
        };

        const expectedWorkspace = workspaces.active();

        if (
          health.workspaceId === (expectedWorkspace?.id ?? '') &&
          health.industryId === (expectedWorkspace?.industryId ?? '')
        ) {
          return;
        }

        throw new Error(
          `Backend workspace mismatch: expected ${
            expectedWorkspace?.industryId ?? 'launcher'
          }, received ${health.industryId ?? 'unknown'}`
        );
      }

      lastError = new Error(
        `Local API health check returned ${response.status}.`
      );
    } catch (error) {
      lastError = error;
    }

    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('The local API did not restart after saving the database configuration.');
}

async function createWindow(): Promise<void> {
  const window = new BrowserWindow({
    width: 1586,
    height: 992,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#f8fafc',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      // The preload exposes only the narrow print/PDF bridge below. Keeping
      // Node integration disabled and context isolation enabled preserves the
      // renderer boundary while allowing Electron's preload IPC to load in
      // both development and packaged builds.
      sandbox: false,
      preload: join(__dirname, '../preload/index.mjs'),
    },
  });
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key.toLowerCase() === 'i' && input.shift && (process.platform === 'darwin' ? input.meta : input.control)) {
      event.preventDefault();
      void window.loadFile(join(__dirname, '../renderer/index.html'), { query: { chooseWorkspace: '1' } });
    }
  });
  window.webContents.on('did-fail-load', (_event, code, description, url) => {
  console.error('[Renderer load failure]', code, description, url);
});

window.webContents.on('render-process-gone', (_event, details) => {
  console.error('[Renderer crashed]', details);
});

window.webContents.on('console-message', (...args) => {
  console.log('[Renderer console]', ...args.slice(1));
});


  const activePackage = app.isPackaged ? await getActiveIndustryEntry() : null;
  if (activePackage) {
    await window.loadFile(activePackage);
  } else if (process.env.ELECTRON_RENDERER_URL) {
    await window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    await window.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

async function getActiveIndustryEntry(): Promise<string | null> {
  try {
    const active = JSON.parse(await readFile(join(app.getPath('userData'), 'active-industry.json'), 'utf8')) as { industryId: IndustryId };
    if (active.industryId !== workspaces.active()?.industryId) return null;
    const installed = await industryPackages?.installedPackages();
    return installed?.find((item) => item.industryId === active.industryId)?.entryPoint ?? null;
  } catch { return null; }
}

if (process.env.YENKASA_CLEAN_INSTALL_DIR) {
  const cleanProfilePath = resolve(process.env.YENKASA_CLEAN_INSTALL_DIR);
  mkdirSync(cleanProfilePath, { recursive: true });
  app.setPath('userData', cleanProfilePath);
  console.info('[installer-test] isolated profile:', app.getPath('userData'));
} else if (process.argv.includes('--clean-install-test')) {
  app.setPath('userData', join(app.getPath('temp'), 'YenkasaBusinessSuite-clean-install-test'));
  console.info('[installer-test] isolated profile:', app.getPath('userData'));
}

// Packages are shared; organization databases, credentials and browser sessions are separate.
const suiteDataPath = app.getPath('userData');
if (!app.requestSingleInstanceLock()) app.exit(0);
const workspaces = new WorkspaceManager(suiteDataPath);
// Register legacy databases in place. SQLite backup includes any committed WAL data.
for (const directory of ['.', ...industryPackageCatalog.map(item => `organizations/${item.industryId}`)]) {
  const path = resolve(suiteDataPath, directory);
  if (!existsSync(join(path, 'data', 'yenkasa-local.db')) || workspaces.list().some(item => workspaces.path(item) === path)) continue;
  const service = app.isPackaged ? join(process.resourcesPath, 'local-api') : join(__dirname, '../../../..', 'services/local-api');
  const executable = app.isPackaged ? join(service, process.platform === 'win32' ? 'local-api.exe' : 'local-api') : join(service, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const args = app.isPackaged ? ['--inspect-workspace', path] : [join(service, 'workspace_storage.py'), path];
  const inspected = JSON.parse(execFileSync(executable, args, { encoding: 'utf8', timeout: 30000 })) as { industryId: string | null; backupPath: string | null };
  if (inspected.industryId && inspected.backupPath) {
    const workspace = workspaces.adopt(inspected.industryId, directory, inspected.backupPath);
    // Preserve the legacy database without making it the suite-wide default.
    void workspace;
  }
}
const activeWorkspace = workspaces.active();
const runtimePath = activeWorkspace ? workspaces.path(activeWorkspace) : join(suiteDataPath, 'launcher');
mkdirSync(runtimePath, { recursive: true });
app.setPath('userData', runtimePath);
app.setPath('sessionData', runtimePath);
let switchingWorkspace = false;
async function switchOrganizationWorkspace(industryId: IndustryId): Promise<boolean> {
  if (!industryPackageCatalog.some(item => item.industryId === industryId && item.releaseStatus !== 'COMING_SOON')) throw new Error('This industry is not available.');
  if (workspaces.active()?.industryId === industryId) return false;
  if (switchingWorkspace) throw new Error('A workspace switch is already in progress.');
  if (app.isPackaged && !(await industryPackages?.installedPackages())?.some(item => item.industryId === industryId)) throw new Error('Install the industry package from the launcher first.');
  switchingWorkspace = true;
  const previous = workspaces.active();
  try {
    await stopLocalApi();
    const workspace = workspaces.ensure(industryId);
    workspaces.activate(workspace);
    await startLocalApi();
    await waitForLocalApiReady();
    const selectionResponse = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`);
    if (!selectionResponse.ok) throw new Error('The selected workspace could not be read.');
    const selection = await selectionResponse.json() as { industryProfile?: string };
    if (selection.industryProfile && selection.industryProfile !== industryId) throw new Error(`Workspace database belongs to ${selection.industryProfile}, not ${industryId}.`);
    if (!selection.industryProfile) {
      const response = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Role': 'HQ_ADMIN' }, body: JSON.stringify({ industryProfile: industryId }) });
      if (!response.ok) throw new Error('Unable to initialize the selected workspace.');
    }
    process.env.LOCAL_API_PORT = String(localApiPort);
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) throw new Error('The application window is unavailable.');
    if (app.isPackaged) await window.loadFile(join(__dirname, '../renderer/index.html'), { query: { configureIndustry: industryId } });
    else await window.webContents.reload();
    return true;
  } catch (error) {
    await stopLocalApi();
    if (previous) workspaces.activate(previous);
    try { await startLocalApi(); await waitForLocalApiReady(); } catch (recoveryError) { console.error('[workspace] failed to recover previous backend', recoveryError); }
    switchingWorkspace = false;
    throw error;
  } finally { switchingWorkspace = false; }
}

app.whenReady().then(async () => {
  if (app.isPackaged) {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []),
      { label: 'Workspaces', submenu: [
        { label: 'Choose industry...', accelerator: 'CmdOrCtrl+Shift+I', click: () => {
          const window = BrowserWindow.getAllWindows()[0];
          if (window) void window.loadFile(join(__dirname, '../renderer/index.html'), { query: { chooseWorkspace: '1' } });
        } },
        ...industryPackageCatalog.filter(item => item.releaseStatus !== 'COMING_SOON').map(item => ({ label: item.packageName, click: () => {
          void switchOrganizationWorkspace(item.industryId).catch(error => dialog.showErrorBox('Unable to switch workspace', String(error.message)));
        } })),
      ] },
      { role: 'editMenu' }, { role: 'windowMenu' },
    ]));
  }
  industryPackages = new IndustryPackageManager({
    rootPath: suiteDataPath, platform: process.platform, architecture: process.arch, coreVersion: app.getVersion(),
    fetchImpl: (input, init) => net.fetch(input instanceof URL ? input.toString() : input, init),
    onProgress: (snapshot: PackageTransferSnapshot) => {
      for (const window of BrowserWindow.getAllWindows()) window.webContents.send('industry:download-progress', snapshot);
    },
  });
  await startLocalApi();
  await waitForLocalApiReady();
  if (activeWorkspace) {
    const selection = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`).then(response => response.json()) as { industryProfile?: string };
    if (selection.industryProfile && selection.industryProfile !== activeWorkspace.industryId) throw new Error('Workspace database industry does not match its registry.');
    if (!selection.industryProfile) {
      const response = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Role': 'HQ_ADMIN' }, body: JSON.stringify({ industryProfile: activeWorkspace.industryId }) });
      if (!response.ok) throw new Error('Unable to initialize the selected workspace.');
    }
  }
  process.env.LOCAL_API_PORT = String(localApiPort);
  await createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});
app.on('before-quit', () => { void stopLocalApi(); });
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
