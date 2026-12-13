import { app, BrowserWindow, dialog, ipcMain, safeStorage, session as electronSession, Menu, net } from 'electron';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IndustryPackageManager, type PackageTransferSnapshot } from './industry-package-manager';
import { industryPackageCatalog, type IndustryId } from '@yenkasa/industry-registry';
import { compare, version } from './update-protocol.mjs';
import { registerUpdater } from './desktop-updater';
import { WorkspaceManager, legacyDatabaseName, validateLocalDatabaseName, type Workspace } from './workspace-manager';
import { independentIndustry } from './industry-runtime-selection';
import { SuiteAuthorityRuntime } from './suite-authority-runtime';
import { PairedIndustryRuntime } from './paired-industry-runtime';
import { ExecutableIndustryRuntime } from './executable-industry-runtime';
import { exportDocument } from './document-export';
import type { RuntimeWorkspace } from './industry-runtime-contract';

let localApi: ChildProcess | undefined;
let localApiStopping: Promise<void> | undefined;
let localApiPort = 8765;
let industryPackages: IndustryPackageManager | undefined;
let savingCloudConfig = false;
let shuttingDown = false;
let backendStoppedForQuit = false;
let updaterInstalling = false;
const loadedIndustryEntries = new WeakMap<BrowserWindow, string>();

const bundledSchool = 'SCHOOL_MANAGEMENT';
function usesBundledSchool(industryId: IndustryId): boolean {
  const core = version(app.getVersion());
  return industryId === bundledSchool && core !== null && compare(core, version('0.1.3')!) >= 0;
}

function beverageDevelopmentEntry() {
  const directory = process.env.YENKASA_BEVERAGE_FRONTEND_DIR;
  return !app.isPackaged && directory ? join(resolve(directory), 'index.html') : undefined;
}

ipcMain.on('desktop:release-info', event => {
  if (event.senderFrame === event.sender.mainFrame && BrowserWindow.fromWebContents(event.sender)) {
    const beverageEntry = beverageDevelopmentEntry();
    const beverageBackend = process.env.YENKASA_BEVERAGE_BACKEND_DIR;
    event.returnValue = {
      version: app.getVersion(),
      bundledSchool: usesBundledSchool(bundledSchool),
      beverageDevelopmentSource: Boolean(beverageEntry && existsSync(beverageEntry) &&
        beverageBackend && existsSync(join(resolve(beverageBackend), 'host_entry.py'))),
      apiBaseUrl: `http://127.0.0.1:${localApiPort}`,
    };
  }
});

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

function readStoredCloudConfig(path = cloudConfigPath()): StoredCloudConfig | null {
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as LegacyStoredCloudConfig;
    if (raw.databaseHost && raw.databaseUser && raw.databaseName) {
      return {
        projectUrl: raw.projectUrl ?? '',
        projectRef: raw.projectRef ?? '',
        databaseHost: raw.databaseHost,
        databasePort: Number(raw.databasePort ?? 5432),
        databaseName: raw.databaseName,
        databaseUser: raw.databaseUser,
        encryptedPassword: raw.encryptedPassword ?? '',
      };
    }
    if (!raw.databaseUrl) return null;
    const parsed = new URL(raw.databaseUrl.replace('postgresql+psycopg://', 'postgresql://'));
    return {
      projectUrl: raw.projectUrl ?? '',
      projectRef: raw.projectRef ?? '',
      databaseHost: parsed.hostname,
      databasePort: Number(parsed.port || 6543),
      databaseName: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
      databaseUser: decodeURIComponent(parsed.username),
      encryptedPassword: raw.encryptedPassword ?? '',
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

function databaseHelper(mode: string, args: string[] = [], payload?: unknown, timeout = 60000): Promise<string> {
  const service = app.isPackaged ? join(process.resourcesPath, 'local-api') : join(__dirname, '../../../..', 'services/local-api');
  const executable = app.isPackaged ? join(service, process.platform === 'win32' ? 'local-api.exe' : 'local-api')
    : join(service, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const command = app.isPackaged ? [mode, ...args] : [join(service, 'entrypoint.py'), mode, ...args];
  return new Promise((accept, reject) => {
    const child = spawn(executable, command, { cwd: service, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let output = '';
    let overflow = false;
    const timer = setTimeout(() => child.kill(), timeout);
    child.stdin.on('error', () => undefined);
    child.stdout.setEncoding('utf8').on('data', chunk => {
      if (output.length + chunk.length > 1024 * 1024) { overflow = true; child.kill(); return; }
      output += chunk;
    });
    child.once('error', () => { clearTimeout(timer); reject(new Error('The database service could not start.')); });
    child.once('close', code => {
      clearTimeout(timer);
      if (overflow || code !== 0) reject(new Error('The database operation did not complete. Try again.'));
      else accept(output);
    });
    child.stdin.end(payload === undefined ? undefined : JSON.stringify(payload));
  });
}

function requireDesktopFrame(event: Electron.IpcMainInvokeEvent) {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (window && event.senderFrame === event.sender.mainFrame && event.senderFrame?.url) {
    const source = new URL(event.senderFrame.url);
    if (source.protocol === 'file:') {
      const path = fileURLToPath(source);
      if (path === join(__dirname, '../renderer/index.html') || path === loadedIndustryEntries.get(window)) return;
    } else if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL &&
               source.origin === new URL(process.env.ELECTRON_RENDERER_URL).origin) {
      return;
    }
  }
  throw new Error('Untrusted application window.');
}

type CloudAssessment = {
  state: 'connection_failed' | 'database_not_found' | 'database_not_initialized' | 'database_initialized' | 'incompatible_database' | 'ready_for_association';
  available: boolean; compatible: boolean; databaseName?: string; workspaceId?: string; organizationId?: string; message?: string;
};

function databaseWorkspace(id?: string) {
  const workspace = id ? cloudWorkspaceForConnection(id) : workspaces.active();
  if (!workspace || !industryPackageCatalog.some(item => item.industryId === workspace.industryId && item.releaseStatus !== 'COMING_SOON')) {
    throw new Error('Open an industry workspace before configuring its database.');
  }
  return workspace;
}

function cloudWorkspaceForConnection(id: string) {
  const configPath = selectedCloudPath(id);
  return workspaces.list().find(workspace => join(workspaces.path(workspace), 'cloud-database-config.json') === configPath);
}

async function cloudCredentials(input: CloudConfigInput, id?: string, reuseSaved = true): Promise<StoredCloudConfig & { databasePassword: string }> {
  const current = reuseSaved ? readStoredCloudConfig(selectedCloudPath(id)) : null;
  const databaseHost = input.databaseHost.trim();
  const databaseUser = input.databaseUser.trim();
  const databasePort = Number(input.databasePort);
  const databaseName = input.databaseName.trim();
  if (!databaseHost || !databaseUser || !databaseName || !Number.isInteger(databasePort) || databasePort < 1 || databasePort > 65535 ||
      /[\s/,@?#]/.test(databaseHost)) {
    throw new Error('Enter a valid PostgreSQL host, port, database name and user.');
  }
  const projectRef = input.projectRef.trim();
  const projectUrl = input.projectUrl.trim();
  if (projectUrl) {
    const parsed = new URL(projectUrl);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash ||
        (parsed.hostname.endsWith('.supabase.co') && parsed.hostname !== `${projectRef.toLowerCase()}.supabase.co`)) {
      throw new Error('Enter the HTTPS project URL and its matching project reference.');
    }
  }
  const sameServer = current?.databaseHost === databaseHost && current.databaseUser === databaseUser &&
    current.databasePort === databasePort;
  if (id && current && (!sameServer || current.databaseName !== databaseName)) throw new Error('Repair must retain the saved database identity.');
  const databasePassword = input.databasePassword || (sameServer ? await decryptCloudPassword(current) : '');
  if (!databasePassword) throw new Error('Enter the PostgreSQL password.');
  return { projectUrl, projectRef, databaseHost, databasePort, databaseName, databaseUser, databasePassword, encryptedPassword: '' };
}

async function assessCloud(input: CloudConfigInput, id?: string, operation = 'test', explicitWorkspace?: Workspace): Promise<CloudAssessment> {
  const config = await cloudCredentials(input, id);
  const workspace = explicitWorkspace ?? (id ? cloudWorkspaceForConnection(id) : workspaces.active());
  if (!workspace && id && operation === 'test') {
    const legacy = JSON.parse(await databaseHelper('--discover-cloud', [], config));
    return { ...legacy, state: !legacy.available ? 'connection_failed' : legacy.compatible ? 'ready_for_association' : 'incompatible_database' };
  }
  if (!workspace) throw new Error('Choose an industry workspace first.');
  return JSON.parse(await databaseHelper('--cloud-database-admin', [], { config, industry: workspace.industryId, operation }));
}

function selectedCloudPath(id?: string): string {
  if (!id) return cloudConfigPath();
  const path = discoveredCloudPaths.get(id);
  if (!path) throw new Error('Refresh and select a saved cloud connection.');
  return path;
}
ipcMain.handle('cloud:get-config', async (event, id?: string) => {
  requireDesktopFrame(event);
  const config = readStoredCloudConfig(selectedCloudPath(id));
  const workspace = id ? cloudWorkspaceForConnection(id) : workspaces.active();
  return {
    projectUrl: config?.projectUrl ?? '',
    projectRef: config?.projectRef ?? '',
    databaseHost: config?.databaseHost ?? '',
    databasePort: config?.databasePort ?? 5432,
    databaseName: config?.databaseName ?? '',
    databaseUser: config?.databaseUser ?? '',
    localDatabaseName: workspace ? workspaces.databaseName(workspace) : '',
    passwordConfigured: Boolean(await decryptCloudPassword(config)),
  };
});

ipcMain.handle('cloud:test-config', async (event, input: CloudConfigInput, id?: string, industryId?: IndustryId) => {
  requireDesktopFrame(event);
  if (industryId && !industryPackageCatalog.some(item => item.industryId === industryId && item.releaseStatus !== 'COMING_SOON')) {
    throw new Error('Choose an available industry.');
  }
  const workspace = industryId ? { industryId } as Workspace : undefined;
  const verification = await assessCloud(input, id, 'test', workspace);
  return { ...verification, ok: verification.available };
});

function protectCloudConfig(credentials: Awaited<ReturnType<typeof cloudCredentials>>): StoredCloudConfig {
  if (!safeStorage.isEncryptionAvailable() ||
      (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) {
    throw new Error('The operating-system credential store is unavailable on this device.');
  }
  const { databasePassword, ...config } = credentials;
  return { ...config, encryptedPassword: safeStorage.encryptString(databasePassword).toString('base64') };
}

async function writeCloudConfig(configPath: string, stored: StoredCloudConfig): Promise<void> {
  await mkdir(join(configPath, '..'), { recursive: true });
  const temporaryPath = `${configPath}.tmp`;
  await writeFile(temporaryPath, JSON.stringify(stored, null, 2), { encoding: 'utf8', mode: 0o600 });
  await chmod(temporaryPath, 0o600);
  await rename(temporaryPath, configPath);
}

async function validateCloudAssociation(workspace: Workspace | undefined, configPath: string, verification: CloudAssessment,
  credentials: StoredCloudConfig, repair = false): Promise<void> {
  if (!verification.compatible) throw new Error(verification.message ?? 'Test and initialize a compatible database before saving.');
  if (repair) return; // Credentials only. cloudCredentials already verifies the saved target is unchanged.
  if (!workspace) throw new Error('Choose an industry workspace first.');
  if (verification.state === 'ready_for_association') {
    const local = JSON.parse(await databaseHelper('--discover-workspace', [workspaces.path(workspace), workspaces.databaseName(workspace)]));
    if (!local.compatible || !local.organizationId || local.organizationId !== verification.organizationId ||
        local.workspaceId !== verification.workspaceId || local.industryId !== workspace.industryId) {
      throw new Error('This initialized database belongs to another organization or needs verified association.');
    }
  }
  for (const other of workspaces.list()) {
    const path = join(workspaces.path(other), 'cloud-database-config.json');
    if (path === configPath) continue;
    const saved = readStoredCloudConfig(path);
    if (saved?.databaseHost.toLowerCase() === credentials.databaseHost.toLowerCase() &&
        saved.databasePort === credentials.databasePort && saved.databaseName === credentials.databaseName) {
      throw new Error('This cloud database is already configured for another workspace on this device.');
    }
  }
}

ipcMain.handle('cloud:save-config', async (event, input: CloudConfigInput, id?: string) => {
  requireDesktopFrame(event);
  if (savingCloudConfig || switchingWorkspace || shuttingDown || updaterInstalling) throw new Error('The workspace backend is busy. Try again shortly.');
  savingCloudConfig = true;
  try {
    const configPath = selectedCloudPath(id);
    const credentials = await cloudCredentials(input, id);
    const verification = await assessCloud(input, id);
    await validateCloudAssociation(id ? cloudWorkspaceForConnection(id) : workspaces.active(), configPath, verification, credentials, Boolean(id));
    const stored = protectCloudConfig(credentials);
    const previous = readStoredCloudConfig(configPath);
    await writeCloudConfig(configPath, stored);
    if (configPath === cloudConfigPath()) {
      try { await restartLocalApi(); }
      catch (error) {
        if (previous) await writeCloudConfig(configPath, previous);
        else await unlink(configPath);
        await restartLocalApi();
        throw error;
      }
    }
    return { ok: true, passwordConfigured: true };
  } finally { savingCloudConfig = false; }
});

ipcMain.handle('cloud:prepare-database', async (event, input: CloudConfigInput) => {
  requireDesktopFrame(event);
  if (savingCloudConfig || switchingWorkspace || shuttingDown || updaterInstalling) throw new Error('Another database operation is in progress.');
  savingCloudConfig = true;
  try {
    databaseWorkspace();
    return await assessCloud(input, undefined, 'create');
  } finally { savingCloudConfig = false; }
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
    const suggestedName = basename(requestedPath || 'Yenkasa-Invoice.pdf');
    return exportDocument(
      () => dialog.showSaveDialog(window, {
        title: 'Save document as PDF',
        defaultPath: join(app.getPath('documents'), suggestedName.toLowerCase().endsWith('.pdf') ? suggestedName : `${suggestedName}.pdf`),
        filters: [{ name: 'PDF document', extensions: ['pdf'] }],
      }),
      () => window.webContents.printToPDF({
        printBackground: true,
        pageSize: requestedPageSize?.startsWith('A5') ? 'A5'
          : requestedPageSize?.startsWith('Letter') ? 'Letter'
          : requestedPageSize?.startsWith('80 mm') ? { width: 80000, height: 200000 }
          : requestedPageSize?.startsWith('58 mm') ? { width: 58000, height: 200000 } : 'A4',
        margins: { marginType: 'none' },
      }),
      (path, pdf) => writeFile(path, pdf),
    );
  },
);

ipcMain.handle('desktop:export-spreadsheet', async (event, content: string, suggestedName?: string) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) return null;
  if (typeof content !== 'string' || content.length > 20_000_000 || !content.startsWith('<?xml version="1.0"')) {
    throw new Error('Invalid spreadsheet data');
  }
  const name = basename(suggestedName || 'Yenkasa-school-report.xml');
  return exportDocument(
    () => dialog.showSaveDialog(window, {
      title: 'Save report for Excel',
      defaultPath: join(app.getPath('documents'), name.toLowerCase().endsWith('.xml') ? name : `${name}.xml`),
      filters: [{ name: 'Excel XML spreadsheet', extensions: ['xml'] }],
    }),
    () => content,
    (path, data) => writeFile(path, data, 'utf8'),
  );
});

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
  return industryPackages.discoverPackages();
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
ipcMain.handle('industry:launch-installed', async (event, industryId: IndustryId, beverageLogin?: unknown) => {
  requireDesktopFrame(event);
  if (beverageLogin !== undefined && (industryId !== independentIndustry || beverageLogin !== 'staff')) {
    throw new Error('Invalid industry login selection.');
  }
  if (workspaces.active()?.industryId !== industryId) throw new Error('Open this industry workspace before launching its application.');
  const entry = await resolveIndustryEntry(industryId);
  if (!entry) throw new Error(`No installed package is registered for ${industryId}.`);
  await writeFile(activeIndustryPath(), JSON.stringify({ industryId, version: entry.version }, null, 2), { mode: 0o600 });
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) throw new Error('The application window is unavailable.');
  loadedIndustryEntries.set(window, entry.entryPoint);
  const query: Record<string, string> = {};
  if (entry.bundled) query.bundledSchool = '1';
  if (beverageLogin === 'staff') query.beverageLogin = 'staff';
  await window.loadFile(entry.entryPoint, { query });
  return true;
});
ipcMain.handle('workspace:current', () => {
  const active = workspaces.active();
  return active ? { ...active, localDatabaseName: workspaces.databaseName(active), databaseConfigured: existsSync(workspaces.databasePath(active)) } : null;
});
ipcMain.handle('workspace:list', () => workspaces.list());
const discoveredCloudPaths = new Map<string, string>();
const discoveredLocalWorkspaces = new Map<string, { directory: string; industryId: IndustryId; workspaceId: string | null; organizationId: string | null; registryId?: string }>();
ipcMain.handle('database:restore-manifest', async (event, ownerSession: string) => {
  requireDesktopFrame(event);
  const workspace = workspaces.active();
  if (!workspace || typeof ownerSession !== 'string' || !ownerSession.trim()) {
    throw new Error('An active workspace and owner session are required.');
  }
  const local = JSON.parse(await databaseHelper('--discover-workspace',
    [workspaces.path(workspace), workspaces.databaseName(workspace)])) as {
      compatible: boolean; organizationId: string; workspaceId: string; industryId: string;
    };
  if (!local.compatible || local.industryId !== workspace.industryId) {
    throw new Error('Local database identity requires review.');
  }
  const response = await fetch(`http://127.0.0.1:${localApiPort}/api/workspace/manifest`, {
    headers: { 'x-owner-session': ownerSession }, signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('Authorized cloud manifest retrieval failed.');
  const cloud = await response.json() as Parameters<typeof workspaces.restoreManifest>[2];
  if (workspaces.active()?.id !== workspace.id) throw new Error('Workspace changed during recovery.');
  return workspaces.restoreManifest(workspace.id, local, cloud);
});

ipcMain.handle('database:discover', async (event) => {
  requireDesktopFrame(event);
  type Metadata = {
    available: boolean; compatible: boolean; reason?: string; detail?: string;
    organizationId?: string; workspaceId?: string; industryId?: IndustryId;
    organizationName?: string | null; createdAt?: string | null; databaseName?: string;
    schemaVersion?: string; recordCounts?: Record<string, number>;
  };
  const service = app.isPackaged ? join(process.resourcesPath, 'local-api') : join(__dirname, '../../../..', 'services/local-api');
  const executable = app.isPackaged
    ? join(service, process.platform === 'win32' ? 'local-api.exe' : 'local-api')
    : join(service, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  discoveredCloudPaths.clear();
  const workspaceRecords = workspaces.list();
  const locations = new Set<string>([...workspaceRecords.map(workspace => workspaces.path(workspace)), join(suiteDataPath, '.')]);
  for (const parentName of ['workspaces', 'organizations']) {
    const parent = join(suiteDataPath, parentName);
    if (!existsSync(parent)) continue;
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      if (entry.isDirectory()) locations.add(join(parent, entry.name));
    }
  }
  const localRows: Array<{ key: string; location: string; metadata: Metadata; workspace?: (typeof workspaceRecords)[number] }> = [];
  const cloudRows: Array<{ key: string; location: string; workspace?: (typeof workspaceRecords)[number]; metadata: Metadata; configuredIndustry: IndustryId | null; association?: { projectRef: string; databaseName: string } }> = [];
  for (const location of locations) {
    const workspace = workspaceRecords.find(item => resolve(workspaces.path(item)) === resolve(location));
    const name = workspace ? workspaces.databaseName(workspace) : legacyDatabaseName;
    const databasePath = workspace ? workspaces.databasePath(workspace) : join(location, 'data', name);
    let local: Metadata = { available: false, compatible: false, reason: 'database_missing' };
    if (existsSync(databasePath)) {
      try {
        local = JSON.parse(execFileSync(executable, app.isPackaged
          ? ['--discover-workspace', location, name]
          : [join(service, 'entrypoint.py'), '--discover-workspace', location, name],
        { encoding: 'utf8', timeout: 15000 })) as Metadata;
      } catch {
        local = { available: true, compatible: false, reason: 'database_inspection_failed' };
      }
    }
    if (local.available || workspace) {
      localRows.push({ key: `local:${workspace?.id ?? resolve(location)}`, location,
        metadata: { ...local, databaseName: name }, workspace });
    }

    const configPath = join(location, 'cloud-database-config.json');
    if (!existsSync(configPath)) continue;
    try {
      const stored = JSON.parse(readFileSync(configPath, 'utf8')) as LegacyStoredCloudConfig;

      let cloudConfig: StoredCloudConfig;
      if (stored.databaseHost && stored.databaseName && stored.databaseUser) {
        cloudConfig = {
          projectUrl: stored.projectUrl ?? '', projectRef: stored.projectRef ?? '',
          databaseHost: stored.databaseHost, databasePort: Number(stored.databasePort ?? 5432),
          databaseName: stored.databaseName, databaseUser: stored.databaseUser,
          encryptedPassword: stored.encryptedPassword ?? '',
        };
      } else if (stored.databaseUrl) {
        const parsed = new URL(stored.databaseUrl.replace('postgresql+psycopg://', 'postgresql://'));
        cloudConfig = {
          projectUrl: stored.projectUrl ?? '', projectRef: stored.projectRef ?? '',
          databaseHost: parsed.hostname, databasePort: Number(parsed.port || 6543),
          databaseName: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
          databaseUser: decodeURIComponent(parsed.username), encryptedPassword: stored.encryptedPassword ?? '',
        };
      } else continue;
      const password = await decryptCloudPassword(cloudConfig);
      if (!password) {
        cloudRows.push({ key: `cloud:${location}`, location, workspace, configuredIndustry: (workspace?.industryId ?? null) as IndustryId | null, metadata: { available: false, compatible: false, databaseName: cloudConfig.databaseName, reason: 'credentials_unavailable' } });
        continue;
      }
      const payload = JSON.stringify({ ...cloudConfig, databasePassword: password });
      const cloud = JSON.parse(execFileSync(executable, app.isPackaged
        ? ['--discover-cloud']
        : [join(service, 'entrypoint.py'), '--discover-cloud'],
      { encoding: 'utf8', timeout: 12000, input: payload })) as Metadata;
      cloudRows.push({ key: `cloud:${location}`, location, workspace, configuredIndustry: (workspace?.industryId ?? cloud.industryId ?? null) as IndustryId | null, metadata: cloud, association: cloudConfig.projectRef && cloudConfig.databaseName && cloud.databaseName === cloudConfig.databaseName ? { projectRef: cloudConfig.projectRef, databaseName: cloudConfig.databaseName } : undefined });
    } catch {
      const stored = (() => { try { return JSON.parse(readFileSync(configPath, 'utf8')) as LegacyStoredCloudConfig; } catch { return {}; } })();
      cloudRows.push({ key: `cloud:${location}`, location, workspace, configuredIndustry: (workspace?.industryId ?? null) as IndustryId | null, metadata: { available: false, compatible: false, databaseName: stored.databaseName, reason: 'cloud_unavailable' } });
    }
  }
  const results: Array<Record<string, unknown>> = [];
  discoveredLocalWorkspaces.clear();
  const identityCounts = new Map<string, number>();
  for (const local of localRows) {
    if (local.metadata.workspaceId) identityCounts.set(local.metadata.workspaceId, (identityCounts.get(local.metadata.workspaceId) ?? 0) + 1);
  }
  const sameIdentity = (local: Metadata, cloud: Metadata) => Boolean(
    local.organizationId && local.workspaceId && local.industryId && local.organizationId === cloud.organizationId &&
    local.workspaceId === cloud.workspaceId && local.industryId === cloud.industryId);
  const usedCloud = new Set<string>();
  for (const local of localRows) {
    const matching = cloudRows.find(cloud => !usedCloud.has(cloud.key) && local.metadata.compatible && cloud.metadata.compatible
      && sameIdentity(local.metadata, cloud.metadata));
    if (matching) usedCloud.add(matching.key);
    const associatedCloud = cloudRows.find(cloud => cloud.location === local.location && cloud.metadata.available && cloud.metadata.compatible);
    const duplicateIdentity = Boolean(local.metadata.workspaceId && (identityCounts.get(local.metadata.workspaceId) ?? 0) > 1);
    const saved = local.workspace?.manifest;
    const manifestMismatch = Boolean(saved && local.metadata.organizationId &&
      (saved.organizationId !== local.metadata.organizationId ||
        (saved.workspaceId !== null && saved.workspaceId !== (local.metadata.workspaceId ?? null)) ||
        local.workspace?.industryId !== local.metadata.industryId));
    const verifiedAssociation = associatedCloud && local.metadata.compatible &&
      sameIdentity(local.metadata, associatedCloud.metadata) ? associatedCloud.association : undefined;
    const configuredAssociation = associatedCloud?.association;
    const associationMismatch = Boolean(saved?.cloud && associatedCloud && (!configuredAssociation ||
      saved.cloud.projectRef !== configuredAssociation.projectRef || saved.cloud.databaseName !== configuredAssociation.databaseName));
    const mismatch = associationMismatch || manifestMismatch || duplicateIdentity || Boolean(associatedCloud && !sameIdentity(local.metadata, associatedCloud.metadata));
    // A legacy identity is a recovery candidate, never an authorized match.
    const legacyVerification = Boolean(!duplicateIdentity && associatedCloud && mismatch &&
      local.metadata.organizationId && local.metadata.organizationId === associatedCloud.metadata.organizationId &&
      local.metadata.industryId && local.metadata.industryId === associatedCloud.metadata.industryId &&
      (!local.metadata.workspaceId || !associatedCloud.metadata.workspaceId ||
        local.metadata.workspaceId === local.metadata.organizationId ||
        associatedCloud.metadata.workspaceId === associatedCloud.metadata.organizationId));
    const pending = Boolean(local.workspace && local.metadata.reason === 'organization_pending');
    const legacy = Boolean(local.metadata.reason === 'legacy_migration_required' && local.metadata.organizationId &&
      local.metadata.industryId && (!local.workspace || local.workspace.industryId === local.metadata.industryId));
    const selectableIndustry = local.metadata.industryId ?? local.workspace?.industryId as IndustryId | undefined;
    const canSelect = Boolean(!mismatch && selectableIndustry &&
      (pending || legacy || (local.metadata.compatible && local.metadata.organizationId && local.metadata.workspaceId)));
    if (canSelect && local.workspace && local.metadata.organizationId &&
        local.metadata.industryId === local.workspace.industryId && (legacy || local.metadata.compatible)) {
      workspaces.recordDatabaseObservation(local.workspace.id, {
        schemaVersion: 1, organizationId: local.metadata.organizationId,
        workspaceId: local.metadata.workspaceId ?? null, observedAt: new Date().toISOString(),
        ...(verifiedAssociation || saved?.cloud ? { cloud: verifiedAssociation ?? saved?.cloud } : {}),
      });
    }
    if (canSelect) discoveredLocalWorkspaces.set(local.key, {
      directory: local.location,
      industryId: selectableIndustry!,
      workspaceId: local.metadata.workspaceId ?? null,
      organizationId: local.metadata.organizationId ?? null,
      registryId: local.workspace?.id,
    });
    results.push({
      id: local.key, organizationName: local.metadata.organizationName ?? matching?.metadata.organizationName ?? null,
      organizationId: local.metadata.organizationId ?? matching?.metadata.organizationId ?? null,
      workspaceId: local.metadata.workspaceId ?? matching?.metadata.workspaceId ?? null,
      industryId: local.metadata.industryId ?? matching?.metadata.industryId ?? local.workspace?.industryId ?? null,
      databaseName: local.metadata.databaseName ?? null, localDatabaseName: local.metadata.databaseName ?? null,
      cloudDatabaseName: matching?.metadata.databaseName ?? cloudRows.find(row => row.location === local.location)?.metadata.databaseName ?? null,
      registeredWorkspaceId: local.workspace?.id ?? null,
      createdAt: local.metadata.createdAt ?? matching?.metadata.createdAt ?? null,
      localAvailable: local.metadata.available, cloudAvailable: Boolean(matching?.metadata.available && matching.metadata.compatible),
      compatibility: local.metadata.compatible ? 'compatible' : 'incompatible',
      status: mismatch ? 'identity_mismatch' : pending ? 'setup_pending' : legacy ? 'legacy_migration_required' : !local.metadata.compatible ? 'incompatible' : matching?.metadata.compatible ? 'local_and_cloud' : associatedCloud ? 'cloud_unavailable' : 'local_only',
      schemaVersion: local.metadata.schemaVersion ?? null, recordCounts: local.metadata.recordCounts ?? {},
      recoverableSchool: Boolean(legacyVerification && !associationMismatch && !manifestMismatch && local.workspace?.industryId === 'SCHOOL_MANAGEMENT' && local.metadata.compatible && associatedCloud?.metadata.workspaceId === local.metadata.organizationId && local.metadata.workspaceId !== local.metadata.organizationId),
      selectable: canSelect,
      industryIdForSelection: canSelect ? selectableIndustry : null,
      details: associationMismatch ? 'Cloud association differs from the saved manifest; authorized recovery is required.' : manifestMismatch ? 'Database identity differs from the saved manifest; authorized recovery is required.' : legacyVerification ? 'Legacy local and cloud identities require verified reconciliation before opening.' : duplicateIdentity ? 'Duplicate workspace identity found on this device; manual review is required.' : local.metadata.reason ?? (matching?.metadata.compatible ? null : matching?.metadata.reason ?? null),
    });
  }
  for (const cloud of cloudRows) {
    if (usedCloud.has(cloud.key)) continue;
    const repairId = `cloud:${cloud.location}`;
    discoveredCloudPaths.set(repairId, join(cloud.location, 'cloud-database-config.json'));
    const matchingLocal = localRows.find(local => sameIdentity(local.metadata, cloud.metadata));
    const identityMismatch = Boolean(matchingLocal) || Boolean(cloud.metadata.available && cloud.metadata.compatible && localRows.some(local => local.location === cloud.location && local.metadata.compatible
      && !sameIdentity(local.metadata, cloud.metadata)));
    results.push({
      id: repairId, organizationName: cloud.metadata.organizationName ?? null,
      organizationId: cloud.metadata.organizationId ?? null, workspaceId: cloud.metadata.workspaceId ?? null,
      industryId: cloud.metadata.industryId ?? cloud.workspace?.industryId ?? cloud.configuredIndustry,
      databaseName: cloud.metadata.databaseName ?? null, createdAt: cloud.metadata.createdAt ?? null,
      localAvailable: false, cloudAvailable: Boolean(cloud.metadata.available && cloud.metadata.compatible),
      compatibility: cloud.metadata.compatible ? 'compatible' : 'unknown',
      status: identityMismatch ? 'identity_mismatch' : cloud.metadata.compatible ? 'cloud_only' : ['cloud_unavailable', 'credentials_unavailable'].includes(cloud.metadata.reason ?? '') ? 'cloud_unavailable' : 'incompatible',
      schemaVersion: null, recordCounts: {}, selectable: false, industryIdForSelection: null,
      details: cloud.metadata.reason ?? (cloud.metadata.compatible ? 'Cloud record discovery is available, but local data restoration is not implemented for this database.' : null),
    });
  }
  return results;
});
ipcMain.handle('database:recover-school', async (event, input: {
  workspaceId: string; username: string; password: string;
}) => {
  requireDesktopFrame(event);
  if (savingCloudConfig || switchingWorkspace || shuttingDown || updaterInstalling) {
    throw new Error('Another workspace operation is in progress.');
  }
  const workspace = workspaces.get(input.workspaceId);
  if (!workspace || workspace.industryId !== 'SCHOOL_MANAGEMENT') {
    throw new Error('Choose a registered School Management workspace.');
  }
  if (typeof input.username !== 'string' || typeof input.password !== 'string' ||
      !input.username.trim() || !input.password || input.password.length > 1024) {
    throw new Error('Existing owner credentials are required.');
  }
  const directory = workspaces.path(workspace);
  const bin = app.isPackaged ? join(process.resourcesPath, 'postgresql', 'bin')
    : join(__dirname, '../../packaging/postgresql/bin');
  const tools = Object.fromEntries(['pg_dump', 'pg_restore', 'initdb', 'postgres', 'pg_ctl']
    .map(name => [name, join(bin, name + (process.platform === 'win32' ? '.exe' : ''))]));
  if (process.platform === 'win32' || Object.values(tools).some(path => !existsSync(path))) {
    throw new Error('Verified PostgreSQL recovery runtime is unavailable in this build.');
  }
  savingCloudConfig = true;
  let stopped = false;
  try {
    const config = readStoredCloudConfig(join(directory, 'cloud-database-config.json'));
    const databasePassword = await decryptCloudPassword(config);
    if (!config || !databasePassword) throw new Error('Saved cloud credentials are unavailable.');
    const local = JSON.parse(await databaseHelper('--discover-workspace',
      [directory, workspaces.databaseName(workspace)]));
    const saved = workspace.manifest;
    if (!local.compatible || local.industryId !== 'SCHOOL_MANAGEMENT' || !local.organizationId ||
        !local.workspaceId || local.workspaceId === local.organizationId ||
        (saved && (saved.organizationId !== local.organizationId ||
          (saved.workspaceId !== null && saved.workspaceId !== local.workspaceId) ||
          (saved.cloud && (saved.cloud.projectRef !== config.projectRef ||
            saved.cloud.databaseName !== config.databaseName))))) {
      throw new Error('The saved workspace identity requires manual review.');
    }
    if (workspaces.active()?.id === workspace.id) {
      await stopWorkspaceBackend();
      stopped = true;
    }
    const { encryptedPassword: _encryptedPassword, ...connection } = config;
    const output = JSON.parse(await databaseHelper('--recover-school-workspace', [], {
      directory, name: workspaces.databaseName(workspace),
      username: input.username, password: input.password,
      config: { ...connection, databasePassword }, tools,
    }, 7200000));
    if (!output.ok) throw new Error(output.message || 'Verified recovery failed.');
    return { ok: true, workspaceId: output.workspaceId };
  } finally {
    try { if (stopped) await restartLocalApi(); }
    finally { savingCloudConfig = false; }
  }
});

ipcMain.handle('database:use', async (event, id: string) => {
  requireDesktopFrame(event);
  const discovered = discoveredLocalWorkspaces.get(id);
  if (!discovered) throw new Error('Refresh the workspace list and select a compatible local database.');
  const directory = resolve(discovered.directory);
  const registered = discovered.registryId ? workspaces.get(discovered.registryId)
    : workspaces.list().find(item => resolve(workspaces.path(item)) === directory);
  const current = JSON.parse(await databaseHelper('--discover-workspace', [
    directory, registered ? workspaces.databaseName(registered) : legacyDatabaseName,
  ]));
  const knownLegacy = current.reason === 'legacy_migration_required' &&
    current.industryId === discovered.industryId && current.organizationId === discovered.organizationId &&
    Boolean(current.organizationId) && discovered.workspaceId === null &&
    (!registered || registered.industryId === discovered.industryId);
  if (!knownLegacy && !(registered && current.reason === 'organization_pending' && discovered.workspaceId === null) &&
      (!current.compatible || current.industryId !== discovered.industryId || current.workspaceId !== discovered.workspaceId ||
        current.organizationId !== discovered.organizationId)) {
    throw new Error('The database identity changed after discovery. Refresh before opening.');
  }
  if (registered) {
    if (knownLegacy) {
      const snapshot = JSON.parse(await databaseHelper('--inspect-workspace', [directory, workspaces.databaseName(registered)]));
      if (!snapshot.backupPath || !existsSync(snapshot.backupPath) ||
          snapshot.organizationId !== discovered.organizationId || snapshot.industryId !== discovered.industryId ||
          (snapshot.workspaceId ?? null) !== discovered.workspaceId) {
        throw new Error('The legacy database could not be backed up safely.');
      }
    }
    return switchOrganizationWorkspace(discovered.industryId, registered.id);
  }
  const backup = JSON.parse(await databaseHelper('--inspect-workspace', [directory]));
  if (!backup.backupPath || !existsSync(backup.backupPath) || (backup.workspaceId ?? null) !== discovered.workspaceId || backup.industryId !== discovered.industryId || backup.organizationId !== discovered.organizationId) {
    throw new Error('The existing database could not be safely registered.');
  }
  const workspace = workspaces.adopt(discovered.industryId, relative(suiteDataPath, directory), backup.backupPath, backup.workspaceId || undefined);
  workspaces.recordDatabaseObservation(workspace.id, {
    schemaVersion: 1, organizationId: backup.organizationId,
    workspaceId: backup.workspaceId ?? null, observedAt: new Date().toISOString(),
  });
  return switchOrganizationWorkspace(discovered.industryId, workspace.id);
});

ipcMain.handle('workspace:open', async (event, industryId: IndustryId, workspaceId?: string) => {
  requireDesktopFrame(event);
  return switchOrganizationWorkspace(industryId, workspaceId);
});

ipcMain.handle('database:create-workspace', async (event, input: { industryId: IndustryId; localDatabaseName: string; cloud?: CloudConfigInput }) => {
  requireDesktopFrame(event);
  const { industryId } = input;
  if (!industryPackageCatalog.some(item => item.industryId === industryId && item.releaseStatus !== 'COMING_SOON')) throw new Error('Choose an available industry.');
  if (savingCloudConfig || switchingWorkspace || shuttingDown || updaterInstalling) throw new Error('Another workspace operation is in progress.');
  savingCloudConfig = true;
  let workspace: Workspace;
  try {
    workspace = workspaces.allocate(industryId, input.localDatabaseName);
    const data = join(workspaces.path(workspace), 'data');
    const configPath = join(workspaces.path(workspace), 'cloud-database-config.json');
    let protectedConfig: StoredCloudConfig | undefined;
    if (input.cloud) {
      const credentials = await cloudCredentials(input.cloud, undefined, false);
      protectedConfig = protectCloudConfig(credentials);
      const assessed = JSON.parse(await databaseHelper('--cloud-database-admin', [],
        { config: credentials, industry: industryId, operation: 'create' })) as CloudAssessment;
      if (assessed.state !== 'database_initialized') {
        throw new Error(assessed.message ?? 'Use an empty cloud database for a new organization. Existing organizations must be opened from Available Databases.');
      }
      await validateCloudAssociation(workspace, configPath, assessed, credentials);
    }
    const result = JSON.parse(await databaseHelper('--local-database-admin', [], {
      operation: 'create', directory: data, name: workspace.localDatabaseName, industry: industryId, workspace: workspace.id,
    }));
    if (!result.ok) throw new Error(result.message);
    if (protectedConfig) await writeCloudConfig(configPath, protectedConfig);
    workspaces.register(workspace);
  } finally { savingCloudConfig = false; }
  // A valid draft remains selectable if its industry package is unavailable.
  try { await switchOrganizationWorkspace(industryId, workspace.id); }
  catch { return { id: workspace.id, opened: false }; }
  return { id: workspace.id, opened: true };
});

ipcMain.handle('database:rename-local', async (event, input: {
  workspaceId: string; localDatabaseName: string; username: string; password: string;
}) => {
  requireDesktopFrame(event);
  if (savingCloudConfig || switchingWorkspace || shuttingDown || updaterInstalling) throw new Error('Another workspace operation is in progress.');
  const workspace = workspaces.get(input.workspaceId);
  if (!workspace) throw new Error('Choose a registered workspace.');
  const name = validateLocalDatabaseName(input.localDatabaseName);
  const isActive = workspaces.active()?.id === workspace.id;
  savingCloudConfig = true;
  let stopped = false;
  let renamed = false;
  try {
    if (isActive) { await stopWorkspaceBackend(); stopped = true; }
    const output = JSON.parse(await databaseHelper('--local-database-admin', [], {
      operation: 'rename', directory: join(workspaces.path(workspace), 'data'), old_name: workspaces.databaseName(workspace),
      new_name: name, username: input.username, password: input.password,
    }, 180000));
    if (!output.ok) throw new Error(output.message);
    workspaces.setDatabaseName(workspace.id, name, output.backupPath);
    renamed = true;
    if (isActive) await restartLocalApi();
    return { ok: true, localDatabaseName: name };
  } catch (error) {
    if (stopped) await stopWorkspaceBackend();
    if (renamed) workspaces.setDatabaseName(workspace.id, workspace.localDatabaseName, workspace.backupPath);
    if (stopped) await restartLocalApi();
    throw error;
  } finally { savingCloudConfig = false; }
});
ipcMain.handle('industry:rollback', async (event, industryId: IndustryId) => {
  if (workspaces.active()?.industryId !== industryId) throw new Error('Open this industry workspace before changing its package version.');
  if (!industryPackages) throw new Error('Industry package service is not ready.');
  const previous = await industryPackages.rollbackInstalledPackage(industryId);
  await writeFile(activeIndustryPath(), JSON.stringify({ industryId, version: previous.version }, null, 2), { mode: 0o600 });
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) throw new Error('The application window is unavailable.');
  await window.loadFile(previous.entryPoint);
  return previous;
});

async function findAvailableLocalApiPort(): Promise<number> {
  const candidates = [0];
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

async function licensingStorageKey(): Promise<string> {
  if (!safeStorage.isEncryptionAvailable() ||
      (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) return '';
  const path = join(suiteDataPath, 'beverage-licensing-key');
  try {
    return safeStorage.decryptString(await readFile(path));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return '';
  }
  const key = randomBytes(32).toString('base64');
  try {
    await writeFile(path, safeStorage.encryptString(key), { mode: 0o600, flag: 'wx' });
    return key;
  } catch {
    return '';
  }
}

async function startLocalApi(reusePort = false, authorityCredential?: string): Promise<void> {
  // Never open an independent industry's workspace with the legacy business API.
  // Paired runtime activation remains disabled until its shared setup contract is ready.
  if (workspaces.active()?.industryId === independentIndustry && !authorityCredential) {
    throw new Error('Independent industry runtime is not enabled.');
  }
  if (shuttingDown) throw new Error('The application is closing.');
  if (localApi && localApi.exitCode === null && localApi.signalCode === null) throw new Error('The local backend is already running.');
  if (!reusePort) {
    localApiPort = await findAvailableLocalApiPort();
    if (shuttingDown) throw new Error('The application is closing.');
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

  if (isPackaged && !existsSync(python)) throw new Error('The packaged local backend is missing.');
  const workspace = workspaces.active();
  if (workspace && !existsSync(workspaces.databasePath(workspace))) {
    throw new Error('The saved local database is missing. Choose another workspace or restore a backup.');
  }
  const licenseKey = authorityCredential ? await licensingStorageKey() : '';
  localApi = spawn(python, args, {
    cwd: servicePath,
    env: {
      ...process.env,
      // Never inherit another workspace's operational database or sync target.
      DATABASE_URL: '', CLOUD_DATABASE_URL: '', SYNC_BACKEND_URL: '',
      SUPABASE_URL: '', SUPABASE_PROJECT_REF: '', SUPABASE_PUBLISHABLE_KEY: '', SUPABASE_ANON_KEY: '', SUPABASE_SERVICE_ROLE_KEY: '',
      LOCAL_DATABASE_URL: '', YENKASA_LOCAL_DATABASE_NAME: workspace ? workspaces.databaseName(workspace) : '',
      YENKASA_WORKSPACE_ID: workspaces.active()?.id ?? '',
      YENKASA_WORKSPACE_INDUSTRY: workspaces.active()?.industryId ?? '',
      APP_ENV: isPackaged ? 'production' : (process.env.APP_ENV ?? 'development'),
      DEVICE_ACTIVATION_REQUIRED: isPackaged
        ? 'true'
        : (process.env.DEVICE_ACTIVATION_REQUIRED ?? 'true'),
      LOCAL_API_HOST: '127.0.0.1',
      LOCAL_API_PORT: String(localApiPort),
      YENKASA_BACKEND_PARENT_PIPE: isPackaged ? '1' : '',
      ...cloudEnvironment(),
      ...telemetryEnvironment(),
      YENKASA_BEVERAGE_LICENSE_BINDING: !isPackaged && workspaces.active()?.industryId === independentIndustry
        ? (process.env.YENKASA_BEVERAGE_LICENSE_BINDING ?? '') : '',
      YENKASA_IDENTITY_AUTHORITY_TOKEN: authorityCredential ?? '',
      YENKASA_BEVERAGE_STORAGE_KEY: licenseKey,
      YENKASA_APP_VERSION: app.getVersion(),
      YENKASA_DATA_DIR: join(workspaces.active() ? workspaces.path(workspaces.active()!) : join(suiteDataPath, 'launcher'), 'data'),
    },
    stdio: [isPackaged ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    windowsHide: true,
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
    const config = readStoredCloudConfig();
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
  if (localApiStopping) return localApiStopping;
  if (localApi?.pid && localApi.exitCode === null && localApi.signalCode === null) {
    const processToStop = localApi;
    localApiStopping = new Promise<void>((resolve, reject) => {
      const force = setTimeout(() => {
        if (process.platform === 'win32' && processToStop.pid) {
          const killer = spawn('taskkill.exe', ['/PID', String(processToStop.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
          killer.on('error', () => processToStop.kill());
        } else processToStop.kill('SIGKILL');
      }, 5000);
      const timeout = setTimeout(() => reject(new Error('The previous workspace backend did not stop. Workspace switch cancelled.')), 10000);
      processToStop.once('exit', () => {
        clearTimeout(force); clearTimeout(timeout);
        resolve();
      });
      if (processToStop.stdin) {
        processToStop.stdin.on('error', () => undefined);
        processToStop.stdin.end();
      } else if (process.platform !== 'win32') processToStop.kill();
    });
    try { await localApiStopping; } finally { localApiStopping = undefined; }
  }
  localApi = undefined;
}

function createIndependentRuntime(): PairedIndustryRuntime {
  return new PairedIndustryRuntime(
    environment => new SuiteAuthorityRuntime({
      async launch(workspace: RuntimeWorkspace, trustedEnvironment) {
        const active = workspaces.active();
        if (!active || active.id !== workspace.id || active.industryId !== workspace.industryId ||
            join(workspaces.path(active), 'data') !== workspace.dataDirectory) {
          throw new Error('Authority workspace mismatch');
        }
        await startLocalApi(false, trustedEnvironment.YENKASA_IDENTITY_AUTHORITY_TOKEN);
        return localApiPort;
      },
      stop: stopLocalApi,
    }, environment),
    environment => new ExecutableIndustryRuntime(async () => {
      if (!industryPackages) throw new Error('Industry package manager unavailable');
      if (!app.isPackaged && process.env.YENKASA_BEVERAGE_BACKEND_DIR) {
        const developmentEntry = join(resolve(process.env.YENKASA_BEVERAGE_BACKEND_DIR), 'host_entry.py');
        const developmentPython = join(resolve(__dirname, '../../../../services/local-api'), '.venv', 'bin', 'python');
        if (!existsSync(developmentEntry) || !existsSync(developmentPython)) throw new Error('Beverage development backend or Python runtime is unavailable.');
        return developmentPython;
      }
      const executable = await industryPackages.resolveInstalledBackend(independentIndustry);
      if (!executable) throw new Error('Verified independent backend unavailable');
      return executable;
    }, 120000, {
      YENKASA_IDENTITY_AUTHORITY_TOKEN: environment.YENKASA_IDENTITY_AUTHORITY_TOKEN,
      YENKASA_IDENTITY_AUTHORITY_PORT: environment.YENKASA_IDENTITY_AUTHORITY_PORT,
    }, !app.isPackaged && process.env.YENKASA_BEVERAGE_BACKEND_DIR
      ? [join(resolve(process.env.YENKASA_BEVERAGE_BACKEND_DIR), 'host_entry.py')]
      : []),
  );
}

const independentRuntimeEnabled = true;
let pairedRuntime: PairedIndustryRuntime | undefined;
ipcMain.handle('beverage:setup', async (event, operation: string, payload: unknown, ownerSession: string) => {
  if (event.senderFrame !== event.sender.mainFrame || !BrowserWindow.fromWebContents(event.sender)) throw new Error('Untrusted frame');
  if (workspaces.active()?.industryId !== independentIndustry || !pairedRuntime?.ready) throw new Error('Beverage workspace unavailable');
  if (typeof ownerSession !== 'string' || ownerSession.length > 128 || !payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid setup request');
  return pairedRuntime.setup(operation, payload, ownerSession);
});
ipcMain.handle('beverage:subscription', async (event, operation: string, payload: unknown, session: string) => {
  if (event.senderFrame !== event.sender.mainFrame || !BrowserWindow.fromWebContents(event.sender)) throw new Error('Untrusted frame');
  if (workspaces.active()?.industryId !== independentIndustry || !pairedRuntime?.ready) throw new Error('Beverage workspace unavailable');
  if (typeof session !== 'string' || !session.length || session.length > 128 || !payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid subscription request');
  if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > 8 * 1024 * 1024) throw new Error('Subscription payload too large');
  return pairedRuntime.subscription(operation, payload, session);
});
ipcMain.handle('beverage:catalog', async (event, operation: string, branchId: string, payload: unknown, session: string) => {
  if (event.senderFrame !== event.sender.mainFrame || !BrowserWindow.fromWebContents(event.sender)) throw new Error('Untrusted frame');
  if (workspaces.active()?.industryId !== independentIndustry || !pairedRuntime?.ready) throw new Error('Beverage workspace unavailable');
  if (typeof branchId !== 'string' || !branchId || branchId.length > 36 || typeof session !== 'string' || !session ||
      session.length > 128 || !payload || typeof payload !== 'object' || Array.isArray(payload) ||
      Buffer.byteLength(JSON.stringify(payload), 'utf8') > 16384) throw new Error('Invalid catalog request');
  return pairedRuntime.catalog(operation, branchId, payload, session);
});
ipcMain.handle('beverage:auth', async (event, operation: 'login' | 'owner-login' | 'logout' | 'introspect' | 'activation-status' | 'activate-device', payload: unknown) => {
  if (event.senderFrame !== event.sender.mainFrame || !BrowserWindow.fromWebContents(event.sender)) throw new Error('Untrusted frame');
  if (workspaces.active()?.industryId !== independentIndustry || !pairedRuntime?.ready) throw new Error('Beverage workspace unavailable');
  if (!['login', 'owner-login', 'logout', 'introspect', 'activation-status', 'activate-device'].includes(operation) || !payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid authentication request');
  if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > 16384) throw new Error('Authentication payload too large');
  return pairedRuntime.auth(operation, payload);
});

async function observeWorkspaceDatabase(workspace: Workspace): Promise<void> {
  const current = JSON.parse(await databaseHelper('--discover-workspace', [
    workspaces.path(workspace), workspaces.databaseName(workspace),
  ]));
  const saved = workspaces.get(workspace.id)?.manifest;
  if (current.reason === 'organization_pending' && !saved) return;
  if (!current.organizationId || current.industryId !== workspace.industryId ||
      (!current.compatible && current.reason !== 'legacy_migration_required')) {
    throw new Error('Workspace database identity could not be verified.');
  }
  const workspaceId = current.workspaceId ?? null;
  if (saved && saved.organizationId === current.organizationId && saved.workspaceId === workspaceId) return;
  workspaces.recordDatabaseObservation(workspace.id, {
    schemaVersion: 1, organizationId: current.organizationId, workspaceId,
    observedAt: new Date().toISOString(), ...(saved?.cloud ? { cloud: saved.cloud } : {}),
  });
}

let setupObservationTimer: ReturnType<typeof setTimeout> | undefined;
let setupObservationGeneration = 0;

function stopSetupObservation(): void {
  setupObservationGeneration++;
  if (setupObservationTimer) clearTimeout(setupObservationTimer);
  setupObservationTimer = undefined;
}

function watchPendingOrganization(workspace: Workspace): void {
  stopSetupObservation();
  const generation = setupObservationGeneration;
  const schedule = () => {
    if (generation !== setupObservationGeneration || workspaces.active()?.id !== workspace.id ||
        workspaces.get(workspace.id)?.manifest || shuttingDown) return;
    setupObservationTimer = setTimeout(async () => {
      try {
        if (generation !== setupObservationGeneration || workspaces.active()?.id !== workspace.id) return;
        const current = JSON.parse(await databaseHelper('--discover-workspace', [
          workspaces.path(workspace), workspaces.databaseName(workspace),
        ]));
        if (generation !== setupObservationGeneration || workspaces.active()?.id !== workspace.id ||
            workspaces.get(workspace.id)?.manifest) return;
        if (current.compatible && current.organizationId && current.workspaceId &&
            current.industryId === workspace.industryId) {
          workspaces.recordDatabaseObservation(workspace.id, {
            schemaVersion: 1, organizationId: current.organizationId,
            workspaceId: current.workspaceId, observedAt: new Date().toISOString(),
          });
        }
      } catch {
        console.warn('[workspace] Pending organization manifest observation failed; will retry.');
      } finally { schedule(); }
    }, 15000);
    setupObservationTimer.unref();
  };
  schedule();
}

async function startWorkspaceBackend(): Promise<void> {
  const workspace = workspaces.active();
  if (workspace) await observeWorkspaceDatabase(workspace);
  if (workspace?.industryId === independentIndustry) {
    if (!independentRuntimeEnabled) throw new Error('Independent industry runtime is not enabled.');
    if (pairedRuntime) throw new Error('Independent runtime already owned.');
    const runtime = createIndependentRuntime();
    pairedRuntime = runtime;
    try {
      await runtime.start({ id: workspace.id, industryId: workspace.industryId,
        dataDirectory: join(workspaces.path(workspace), 'data') });
      await observeWorkspaceDatabase(workspace);
      watchPendingOrganization(workspace);
    } catch (error) {
      try { await stopWorkspaceBackend(); }
      catch (cleanup) { throw new AggregateError([error, cleanup], 'Independent runtime startup and cleanup failed.'); }
      throw error;
    }
    return;
  }
  await startLocalApi();
  await waitForLocalApiReady();
  if (workspace) {
    await observeWorkspaceDatabase(workspace);
    watchPendingOrganization(workspace);
  }
}

async function stopWorkspaceBackend(): Promise<void> {
  stopSetupObservation();
  if (pairedRuntime) {
    await pairedRuntime.stop();
    pairedRuntime = undefined;
  } else await stopLocalApi();
}

async function restartLocalApi(): Promise<void> {
  if (workspaces.active()?.industryId === independentIndustry) {
    await stopWorkspaceBackend();
    await startWorkspaceBackend();
    return;
  }
  await stopLocalApi();
  await startLocalApi(true);
  await waitForLocalApiReady();
}

async function waitForLocalApiReady(timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  while (Date.now() < deadline) {
    if (!localApi?.pid || localApi.exitCode !== null || localApi.signalCode !== null) throw new Error('The local backend exited before becoming ready.');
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

function productIconPath(): string {
  const filename = process.platform === 'win32' ? 'yenkasa-africa-emblem.ico' : 'yenkasa-africa-emblem.png';
  return join(
    app.isPackaged ? process.resourcesPath : app.getAppPath(),
    app.isPackaged
      ? `branding/${filename}`
      : `src/assets/branding/${filename}`,
  );
}

async function createWindow(configureIndustry?: IndustryId): Promise<BrowserWindow> {
  const iconPath = productIconPath();
  const window = new BrowserWindow({
    width: 1586,
    height: 992,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#f8fafc',
    icon: iconPath,
    webPreferences: {
      session: electronSession.fromPath(workspaces.active() ? workspaces.path(workspaces.active()!) : join(suiteDataPath, 'launcher')),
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


  // Always enter through the Suite welcome screen. A saved workspace remains
  // active on disk, but must not bypass workspace selection or authentication.
  if (process.env.ELECTRON_RENDERER_URL && !app.isPackaged) {
    const url = new URL(process.env.ELECTRON_RENDERER_URL);
    if (configureIndustry) url.searchParams.set('configureIndustry', configureIndustry);
    await window.loadURL(url.href);
  } else {
    await window.loadFile(join(__dirname, '../renderer/index.html'), { query: configureIndustry ? { configureIndustry } : undefined });
  }
  return window;
}

function activeIndustryPath() {
  const workspace = workspaces.active();
  return join(workspace ? workspaces.path(workspace) : join(suiteDataPath, 'launcher'), 'active-industry.json');
}

async function resolveIndustryEntry(industryId: IndustryId) {
  const entryPoint = industryId === independentIndustry ? beverageDevelopmentEntry() : undefined;
  if (entryPoint) {
    if (existsSync(entryPoint)) {
      console.info('[beverage-dev] Loading the Beverage development frontend:', entryPoint);
      return { version: 'development-source', entryPoint, bundled: false };
    }
    throw new Error('The Beverage development frontend build is missing. Run npm run dev:desktop from the Suite workspace.');
  }
  const installed = (await industryPackages?.installedPackages())?.find(item => item.industryId === industryId);
  if (!usesBundledSchool(industryId)) return installed ? { ...installed, bundled: false } : null;
  const core = version(app.getVersion())!;
  const installedVersion = installed && version(installed.version);
  if (installed && installedVersion && compare(installedVersion, core) > 0) return { ...installed, bundled: false };
  return { version: app.getVersion(), entryPoint: join(__dirname, '../renderer/index.html'), bundled: true };
}

async function getActiveIndustryEntry() {
  try {
    const active = JSON.parse(await readFile(activeIndustryPath(), 'utf8')) as { industryId: IndustryId };
    if (active.industryId !== workspaces.active()?.industryId) return null;
    return await resolveIndustryEntry(active.industryId);
  } catch { return null; }
}

const cleanProfileArgument = process.argv.find(argument =>
  argument.startsWith('--clean-install-test-dir='),
);
const cleanProfilePath = process.env.YENKASA_CLEAN_INSTALL_DIR ||
  cleanProfileArgument?.slice('--clean-install-test-dir='.length);
if (cleanProfilePath) {
  const resolvedCleanProfilePath = resolve(cleanProfilePath);
  mkdirSync(resolvedCleanProfilePath, { recursive: true });
  app.setPath('userData', resolvedCleanProfilePath);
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
  if (!existsSync(join(path, 'data', legacyDatabaseName)) || workspaces.list().some(item => workspaces.path(item) === path)) continue;
  const service = app.isPackaged ? join(process.resourcesPath, 'local-api') : join(__dirname, '../../../..', 'services/local-api');
  const executable = app.isPackaged ? join(service, process.platform === 'win32' ? 'local-api.exe' : 'local-api') : join(service, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const args = app.isPackaged ? ['--inspect-workspace', path] : [join(service, 'entrypoint.py'), '--inspect-workspace', path];
  const inspected = JSON.parse(execFileSync(executable, args, { encoding: 'utf8', timeout: 30000 })) as { industryId: string | null; workspaceId?: string; backupPath: string | null };
  if (inspected.industryId && inspected.backupPath) {
    const workspace = workspaces.adopt(inspected.industryId, directory, inspected.backupPath, inspected.workspaceId || undefined);
    // Preserve the legacy database without making it the suite-wide default.
    void workspace;
  }
}
const activeWorkspace = workspaces.active();
const runtimePath = activeWorkspace ? workspaces.path(activeWorkspace) : join(suiteDataPath, 'launcher');
mkdirSync(runtimePath, { recursive: true });
let switchingWorkspace = false;
async function switchOrganizationWorkspace(industryId: IndustryId, workspaceId?: string): Promise<boolean> {
  if (industryId === independentIndustry && !independentRuntimeEnabled) throw new Error('Independent industry runtime is not enabled.');
  if (!industryPackageCatalog.some(item => item.industryId === industryId && item.releaseStatus !== 'COMING_SOON')) throw new Error('This industry is not available.');
  if (switchingWorkspace || savingCloudConfig || shuttingDown || updaterInstalling) throw new Error('The workspace backend is busy. Try again shortly.');
  const workspace = workspaceId ? workspaces.get(workspaceId) : workspaces.forIndustry(industryId);
  if (!workspace || workspace.industryId !== industryId) throw new Error('Select or create an organization from Available Databases.');
  if (!existsSync(workspaces.databasePath(workspace))) throw new Error('The saved local database is missing. Restore it before continuing.');
  if (workspaces.active()?.id === workspace.id && industryId !== independentIndustry) {
    await waitForLocalApiReady();
    return false;
  }
  switchingWorkspace = true;
  const previous = workspaces.active();
  let transitionStarted = false;
  try {
    const entry = app.isPackaged || industryId === independentIndustry ? await resolveIndustryEntry(industryId) : null;
    if ((app.isPackaged || industryId === independentIndustry) && !entry) {
      throw new Error('Install the industry package from the launcher first.');
    }
    if (industryId === independentIndustry && (app.isPackaged || !process.env.YENKASA_BEVERAGE_BACKEND_DIR) && !(await industryPackages?.resolveInstalledBackend(independentIndustry))) throw new Error('Install a verified Beverage backend first.');
    transitionStarted = true;
    await stopWorkspaceBackend();
    workspaces.activate(workspace);
    await startWorkspaceBackend();
    if (industryId !== independentIndustry) {
      const selectionResponse = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`);
      if (!selectionResponse.ok) throw new Error('The selected workspace could not be read.');
      const selection = await selectionResponse.json() as { industryProfile?: string };
      if (selection.industryProfile && selection.industryProfile !== industryId) throw new Error(`Workspace database belongs to ${selection.industryProfile}, not ${industryId}.`);
      if (!selection.industryProfile) {
        const response = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Role': 'HQ_ADMIN' }, body: JSON.stringify({ industryProfile: industryId }) });
        if (!response.ok) throw new Error('Unable to initialize the selected workspace.');
      }
    }
    process.env.LOCAL_API_PORT = String(localApiPort);
    const window = BrowserWindow.getAllWindows()[0];
    await createWindow(industryId);
    window?.destroy();
    return true;
  } catch (error) {
    if (transitionStarted) {
      try {
        await stopWorkspaceBackend();
        workspaces.setActive(previous);
        await startWorkspaceBackend();
        process.env.LOCAL_API_PORT = String(localApiPort);
      } catch (recoveryError) {
        throw new AggregateError([error, recoveryError], 'Workspace switch failed and previous backend could not be recovered.');
      }
    }
    throw error;
  } finally { switchingWorkspace = false; }
}

app.whenReady().then(async () => {
  if (process.platform === 'darwin') app.dock?.setIcon(productIconPath());
  const updater = registerUpdater({
    parent: () => BrowserWindow.getAllWindows()[0],
    loadScreen: window => {
      if (process.env.ELECTRON_RENDERER_URL && !app.isPackaged) {
        const url = new URL(process.env.ELECTRON_RENDERER_URL);
        url.searchParams.set('coreUpdate', '1');
        return window.loadURL(url.href);
      }
      return window.loadFile(join(__dirname, '../renderer/index.html'), { query: { coreUpdate: '1' } });
    },
    beforeInstall: async () => {
      if (switchingWorkspace || savingCloudConfig || shuttingDown || updaterInstalling) throw new Error('Wait for the workspace backend to finish.');
      updaterInstalling = true;
      await stopWorkspaceBackend();
      backendStoppedForQuit = true;
    },
    ownsBackend: () => updaterInstalling,
    recover: async () => {
      if (!updaterInstalling) return;
      try { await restartLocalApi(); } finally {
        backendStoppedForQuit = false;
        updaterInstalling = false;
      }
    },
  });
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
      { label: 'Settings', submenu: [{ label: 'Check for Updates', click: () => { void updater.check(); } }] },
      { role: 'editMenu' }, { role: 'windowMenu' },
  ]));
  industryPackages = new IndustryPackageManager({
    rootPath: suiteDataPath, platform: process.platform, architecture: process.arch, coreVersion: app.getVersion(),
    schoolBaseline: usesBundledSchool(bundledSchool) ? app.getVersion() : undefined,
    fetchImpl: (input, init) => net.fetch(input instanceof URL ? input.toString() : input, init),
    onProgress: (snapshot: PackageTransferSnapshot) => {
      for (const window of BrowserWindow.getAllWindows()) window.webContents.send('industry:download-progress', snapshot);
    },
  });
  let workspaceStartupFailed = false;
  try { await startWorkspaceBackend(); }
  catch (error) {
    if (!activeWorkspace) throw error;
    workspaceStartupFailed = true;
    await stopWorkspaceBackend();
    workspaces.setActive(null);
    await startWorkspaceBackend();
    console.error('[workspace] workspace startup failed', error instanceof Error ? error.message : '');

  }
  if (!workspaceStartupFailed && activeWorkspace && activeWorkspace.industryId !== independentIndustry) {
    const selection = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`).then(response => response.json()) as { industryProfile?: string };
    if (selection.industryProfile && selection.industryProfile !== activeWorkspace.industryId) throw new Error('Workspace database industry does not match its registry.');
    if (!selection.industryProfile) {
      const response = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Role': 'HQ_ADMIN' }, body: JSON.stringify({ industryProfile: activeWorkspace.industryId }) });
      if (!response.ok) throw new Error('Unable to initialize the selected workspace.');
    }
  }
  process.env.LOCAL_API_PORT = String(localApiPort);
  await createWindow();
  if (workspaceStartupFailed) {
    dialog.showErrorBox('Saved workspace unavailable', 'Check the saved database and industry package in Available Databases before opening the workspace.');
  }
  void updater.startup();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});
app.on('before-quit', event => {
  if (backendStoppedForQuit) return;
  event.preventDefault();
  if (shuttingDown) return;
  shuttingDown = true;
  void stopWorkspaceBackend().then(() => {
    backendStoppedForQuit = true;
    app.quit();
  }).catch(error => {
    shuttingDown = false;
    console.error('[local-api] shutdown failed', error);
  });
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
