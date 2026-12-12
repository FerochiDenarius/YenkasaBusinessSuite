import { app, BrowserWindow, dialog, ipcMain, safeStorage, Menu, net } from 'electron';
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { join, relative, resolve } from 'node:path';
import { IndustryPackageManager, type PackageTransferSnapshot } from './industry-package-manager';
import { industryPackageCatalog, type IndustryId } from '@yenkasa/industry-registry';
import { compare, version } from './update-protocol.mjs';
import { registerUpdater } from './desktop-updater';
import { WorkspaceManager } from './workspace-manager';
import { independentIndustry } from './industry-runtime-selection';
import { SuiteAuthorityRuntime } from './suite-authority-runtime';
import { PairedIndustryRuntime } from './paired-industry-runtime';
import { ExecutableIndustryRuntime } from './executable-industry-runtime';
import type { RuntimeWorkspace } from './industry-runtime-contract';

let localApi: ChildProcess | undefined;
let localApiStopping: Promise<void> | undefined;
let localApiPort = 8765;
let industryPackages: IndustryPackageManager | undefined;
let savingCloudConfig = false;
let shuttingDown = false;
let backendStoppedForQuit = false;
let updaterInstalling = false;

const bundledSchool = 'SCHOOL_MANAGEMENT';
function usesBundledSchool(industryId: IndustryId): boolean {
  const core = version(app.getVersion());
  return industryId === bundledSchool && core !== null && compare(core, version('0.1.3')!) >= 0;
}

ipcMain.on('desktop:release-info', event => {
  if (event.senderFrame === event.sender.mainFrame && BrowserWindow.fromWebContents(event.sender)) {
    event.returnValue = { version: app.getVersion(), bundledSchool: usesBundledSchool(bundledSchool), apiBaseUrl: `http://127.0.0.1:${localApiPort}` };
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

async function cloudApiRequest(path: string, payload: CloudConfigInput, testOnly = false) {
  const response = workspaces.active()?.industryId === independentIndustry && path === '/api/cloud/test'
    ? await (() => { if (!pairedRuntime?.ready) throw new Error('Beverage authority unavailable'); return pairedRuntime.testCloudConnection(payload); })()
    : await fetch(`http://127.0.0.1:${localApiPort}${path}`, {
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

async function testCloudConfig(input: CloudConfigInput, id?: string) {
  const current = readStoredCloudConfig(selectedCloudPath(id));
  const password = input.databasePassword?.trim() || await decryptCloudPassword(current);
  if (id) {
    const service = app.isPackaged ? join(process.resourcesPath, 'local-api') : join(__dirname, '../../../..', 'services/local-api');
    const executable = app.isPackaged ? join(service, process.platform === 'win32' ? 'local-api.exe' : 'local-api') : join(service, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    const result = JSON.parse(execFileSync(executable, app.isPackaged ? ['--discover-cloud'] : [join(service, 'entrypoint.py'), '--discover-cloud'], { encoding: 'utf8', timeout: 15000, input: JSON.stringify({ ...input, databasePassword: password }) }));
    if (!result.available) throw new Error('Database connection failed: ' + String(result.reason ?? 'unknown').replaceAll('_', ' '));
    return result;
  }
  return cloudApiRequest('/api/cloud/test', { ...input, databasePassword: password }, true);
}

function selectedCloudPath(id?: string): string {
  if (!id) return cloudConfigPath();
  const path = discoveredCloudPaths.get(id);
  if (!path) throw new Error('Refresh and select a saved cloud connection.');
  return path;
}
ipcMain.handle('cloud:get-config', async (_event, id?: string) => {
  const config = readStoredCloudConfig(selectedCloudPath(id));
  return {
    projectUrl: config?.projectUrl ?? '',
    projectRef: config?.projectRef ?? '',
    databaseHost: config?.databaseHost ?? '',
    databasePort: config?.databasePort ?? 5432,
    databaseName: config?.databaseName ?? '',
    databaseUser: config?.databaseUser ?? '',
    passwordConfigured: Boolean(await decryptCloudPassword(config)),
  };
});

ipcMain.handle('cloud:test-config', async (_event, input: CloudConfigInput, id?: string) => {
  const result = await testCloudConfig(input, id);
  return { ...result, ok: true };
});

ipcMain.handle('cloud:save-config', async (_event, input: CloudConfigInput, id?: string) => {
  if (savingCloudConfig || switchingWorkspace || shuttingDown || updaterInstalling) throw new Error('The workspace backend is busy. Try again shortly.');
  savingCloudConfig = true;
  try {
    const current = readStoredCloudConfig(selectedCloudPath(id));
    if (id && current && (input.databaseName.trim() !== current.databaseName || input.databaseHost.trim() !== current.databaseHost || input.databaseUser.trim() !== current.databaseUser || Number(input.databasePort) !== current.databasePort)) throw new Error('Repair must retain the saved database identity.');
    const verification = await testCloudConfig(input, id);
    if (id && !verification.compatible) throw new Error('Connection successful, but workspace verification failed: ' + String(verification.reason ?? 'unknown').replaceAll('_', ' ') + '. Existing configuration was not changed.');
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
    const configPath = selectedCloudPath(id);
    await mkdir(join(configPath, '..'), { recursive: true });
    const temporaryPath = `${configPath}.tmp`;
    await writeFile(temporaryPath, JSON.stringify(stored, null, 2), { encoding: 'utf8', mode: 0o600 });
    await chmod(temporaryPath, 0o600);
    await rename(temporaryPath, configPath);
    await chmod(configPath, 0o600);
    if (!id || configPath === cloudConfigPath()) await restartLocalApi();
    return { ok: true, passwordConfigured: true };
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
ipcMain.handle('industry:launch-installed', async (event, industryId: IndustryId) => {
  if (workspaces.active()?.industryId !== industryId) throw new Error('Open this industry workspace before launching its application.');
  const entry = await resolveIndustryEntry(industryId);
  if (!entry) throw new Error(`No installed package is registered for ${industryId}.`);
  await writeFile(activeIndustryPath(), JSON.stringify({ industryId, version: entry.version }, null, 2), { mode: 0o600 });
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) throw new Error('The application window is unavailable.');
  await window.loadFile(entry.entryPoint, entry.bundled ? { query: { bundledSchool: '1' } } : undefined);
  return true;
});
ipcMain.handle('workspace:current', () => {
  const active = workspaces.active();
  return active ? { ...active, databaseConfigured: existsSync(activeIndustryPath()) } : null;
});
ipcMain.handle('workspace:list', () => workspaces.list());
const discoveredCloudPaths = new Map<string, string>();
const discoveredLocalWorkspaces = new Map<string, { directory: string; industryId: IndustryId; workspaceId: string }>();
ipcMain.handle('database:discover', async () => {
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
  const cloudRows: Array<{ key: string; location: string; workspace?: (typeof workspaceRecords)[number]; metadata: Metadata; configuredIndustry: IndustryId | null }> = [];
  for (const location of locations) {
    const databasePath = join(location, 'data', 'yenkasa-local.db');
    const workspace = workspaceRecords.find(item => resolve(workspaces.path(item)) === resolve(location));
    let local: Metadata = { available: false, compatible: false, reason: 'database_missing' };
    if (existsSync(databasePath)) {
      try {
        local = JSON.parse(execFileSync(executable, app.isPackaged
          ? ['--discover-workspace', location]
          : [join(service, 'entrypoint.py'), '--discover-workspace', location],
        { encoding: 'utf8', timeout: 15000 })) as Metadata;
      } catch {
        local = { available: true, compatible: false, reason: 'database_inspection_failed' };
      }
    }
    if (local.available) localRows.push({ key: `local:${local.workspaceId ?? resolve(location)}`, location, metadata: local, workspace });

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
        cloudRows.push({ key: `cloud:${cloudConfig.databaseName}:${workspace?.industryId ?? 'UNKNOWN'}`, location, workspace, configuredIndustry: (workspace?.industryId ?? null) as IndustryId | null, metadata: { available: false, compatible: false, databaseName: cloudConfig.databaseName, reason: 'credentials_unavailable' } });
        continue;
      }
      const payload = JSON.stringify({ ...cloudConfig, databasePassword: password });
      const cloud = JSON.parse(execFileSync(executable, app.isPackaged
        ? ['--discover-cloud']
        : [join(service, 'entrypoint.py'), '--discover-cloud'],
      { encoding: 'utf8', timeout: 12000, input: payload })) as Metadata;
      cloudRows.push({ key: `cloud:${cloud.workspaceId ?? cloudConfig.databaseName}`, location, workspace, configuredIndustry: (workspace?.industryId ?? cloud.industryId ?? null) as IndustryId | null, metadata: cloud });
    } catch {
      const stored = (() => { try { return JSON.parse(readFileSync(configPath, 'utf8')) as LegacyStoredCloudConfig; } catch { return {}; } })();
      cloudRows.push({ key: `cloud:${stored.databaseName ?? 'unknown'}:${workspace?.industryId ?? 'UNKNOWN'}`, location, workspace, configuredIndustry: (workspace?.industryId ?? null) as IndustryId | null, metadata: { available: false, compatible: false, databaseName: stored.databaseName, reason: 'cloud_unavailable' } });
    }
  }
  const results: Array<Record<string, unknown>> = [];
  discoveredLocalWorkspaces.clear();
  const identityCounts = new Map<string, number>();
  for (const local of localRows) {
    if (local.metadata.workspaceId) identityCounts.set(local.metadata.workspaceId, (identityCounts.get(local.metadata.workspaceId) ?? 0) + 1);
  }
  const usedCloud = new Set<string>();
  for (const local of localRows) {
    const matching = cloudRows.find(cloud => !usedCloud.has(cloud.key) && local.metadata.compatible && cloud.metadata.compatible
      && Boolean(local.metadata.organizationId && local.metadata.workspaceId && local.metadata.industryId) && local.metadata.organizationId === cloud.metadata.organizationId && local.metadata.workspaceId === cloud.metadata.workspaceId && local.metadata.industryId === cloud.metadata.industryId);
    if (matching) usedCloud.add(matching.key);
    const associatedCloud = cloudRows.find(cloud => cloud.location === local.location && cloud.metadata.available && cloud.metadata.compatible);
    const duplicateIdentity = Boolean(local.metadata.workspaceId && (identityCounts.get(local.metadata.workspaceId) ?? 0) > 1);
    const mismatch = duplicateIdentity || Boolean(associatedCloud && (local.metadata.workspaceId !== associatedCloud.metadata.workspaceId || local.metadata.industryId !== associatedCloud.metadata.industryId));
    const canSelect = Boolean(local.metadata.compatible && !mismatch && local.metadata.organizationId && local.metadata.industryId && local.metadata.workspaceId);
    if (canSelect) discoveredLocalWorkspaces.set(local.key, {
      directory: local.location,
      industryId: local.metadata.industryId!,
      workspaceId: local.metadata.workspaceId!,
    });
    results.push({
      id: local.key, organizationName: local.metadata.organizationName ?? matching?.metadata.organizationName ?? null,
      organizationId: local.metadata.organizationId ?? matching?.metadata.organizationId ?? null,
      workspaceId: local.metadata.workspaceId ?? matching?.metadata.workspaceId ?? null,
      industryId: local.metadata.industryId ?? matching?.metadata.industryId ?? local.workspace?.industryId ?? null,
      databaseName: matching?.metadata.databaseName ?? local.metadata.databaseName ?? 'yenkasa-local.db',
      createdAt: local.metadata.createdAt ?? matching?.metadata.createdAt ?? null,
      localAvailable: true, cloudAvailable: Boolean(matching?.metadata.available && matching.metadata.compatible),
      compatibility: local.metadata.compatible ? 'compatible' : 'incompatible',
      status: mismatch ? 'identity_mismatch' : !local.metadata.compatible ? 'incompatible' : matching?.metadata.compatible ? 'local_and_cloud' : associatedCloud ? 'cloud_unavailable' : 'local_only',
      schemaVersion: local.metadata.schemaVersion ?? null, recordCounts: local.metadata.recordCounts ?? {},
      selectable: canSelect,
      industryIdForSelection: canSelect ? local.metadata.industryId : null,
      details: duplicateIdentity ? 'Duplicate workspace identity found on this device; manual review is required.' : local.metadata.reason ?? (matching?.metadata.compatible ? null : matching?.metadata.reason ?? null),
    });
  }
  for (const cloud of cloudRows) {
    if (usedCloud.has(cloud.key)) continue;
    const repairId = `cloud:${cloud.location}`;
    discoveredCloudPaths.set(repairId, join(cloud.location, 'cloud-database-config.json'));
    const matchingLocal = localRows.find(local => local.metadata.workspaceId && cloud.metadata.workspaceId
      && Boolean(local.metadata.organizationId && local.metadata.workspaceId && local.metadata.industryId) && local.metadata.organizationId === cloud.metadata.organizationId && local.metadata.workspaceId === cloud.metadata.workspaceId && local.metadata.industryId === cloud.metadata.industryId);
    const identityMismatch = Boolean(matchingLocal) || Boolean(cloud.metadata.available && cloud.metadata.compatible && localRows.some(local => local.location === cloud.location && local.metadata.compatible
      && (!local.metadata.organizationId || !local.metadata.workspaceId || !local.metadata.industryId || local.metadata.organizationId !== cloud.metadata.organizationId || local.metadata.workspaceId !== cloud.metadata.workspaceId || local.metadata.industryId !== cloud.metadata.industryId)));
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
ipcMain.handle('database:use', async (_event, id: string) => {
  const discovered = discoveredLocalWorkspaces.get(id);
  if (!discovered) throw new Error('Refresh the workspace list and select a compatible local database.');
  const directory = resolve(discovered.directory);
  const relativeDirectory = relative(suiteDataPath, directory);
  if (!relativeDirectory || relativeDirectory === '.' || relativeDirectory.startsWith('..') || relativeDirectory.startsWith('/')) {
    throw new Error('This workspace location cannot be safely registered.');
  }
  const registered = workspaces.list().find(item => resolve(workspaces.path(item)) === directory);
  if (!registered) {
    if (workspaces.list().some(item => item.industryId === discovered.industryId)) {
      throw new Error(`A different ${discovered.industryId} workspace is already registered. Neither database was changed.`);
    }
    const service = app.isPackaged ? join(process.resourcesPath, 'local-api') : join(__dirname, '../../../..', 'services/local-api');
    const executable = app.isPackaged
      ? join(service, process.platform === 'win32' ? 'local-api.exe' : 'local-api')
      : join(service, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
    const inspected = JSON.parse(execFileSync(executable, app.isPackaged
      ? ['--inspect-workspace', directory]
      : [join(service, 'workspace_storage.py'), directory],
    { encoding: 'utf8', timeout: 30000 })) as { industryId?: string; backupPath?: string };
    if (inspected.industryId !== discovered.industryId || !inspected.backupPath) {
      throw new Error('The database identity changed after discovery. Refresh and review it before opening.');
    }
    workspaces.adopt(discovered.industryId, relativeDirectory, inspected.backupPath);
  }
  return switchOrganizationWorkspace(discovered.industryId);
});
ipcMain.handle('workspace:open', async (_event, industryId: IndustryId) => switchOrganizationWorkspace(industryId));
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
  const licenseKey = authorityCredential ? await licensingStorageKey() : '';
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

async function startWorkspaceBackend(): Promise<void> {
  const workspace = workspaces.active();
  if (workspace?.industryId === independentIndustry) {
    if (!independentRuntimeEnabled) throw new Error('Independent industry runtime is not enabled.');
    if (pairedRuntime) throw new Error('Independent runtime already owned.');
    const runtime = createIndependentRuntime();
    pairedRuntime = runtime;
    try {
      await runtime.start({ id: workspace.id, industryId: workspace.industryId,
        dataDirectory: join(workspaces.path(workspace), 'data') });
    } catch (error) {
      try { await stopWorkspaceBackend(); }
      catch (cleanup) { throw new AggregateError([error, cleanup], 'Independent runtime startup and cleanup failed.'); }
      throw error;
    }
    return;
  }
  await startLocalApi();
  await waitForLocalApiReady();
}

async function stopWorkspaceBackend(): Promise<void> {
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

async function createWindow(): Promise<void> {
  const iconPath = productIconPath();
  const window = new BrowserWindow({
    width: 1586,
    height: 992,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#f8fafc',
    icon: iconPath,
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


  // Always enter through the Suite welcome screen. A saved workspace remains
  // active on disk, but must not bypass workspace selection or authentication.
  if (process.env.ELECTRON_RENDERER_URL && !app.isPackaged) {
    await window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    await window.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

function activeIndustryPath() {
  const workspace = workspaces.active();
  return join(workspace ? workspaces.path(workspace) : join(suiteDataPath, 'launcher'), 'active-industry.json');
}

async function resolveIndustryEntry(industryId: IndustryId) {
  if (industryId === independentIndustry && !app.isPackaged && process.env.YENKASA_BEVERAGE_FRONTEND_DIR) {
    const entryPoint = join(resolve(process.env.YENKASA_BEVERAGE_FRONTEND_DIR), 'index.html');
    if (existsSync(entryPoint)) {
      console.info('[beverage-dev] Loading the frontend built from the adjacent BeverageManufacturing source.');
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
  if (industryId === independentIndustry && !independentRuntimeEnabled) throw new Error('Independent industry runtime is not enabled.');
  if (!industryPackageCatalog.some(item => item.industryId === industryId && item.releaseStatus !== 'COMING_SOON')) throw new Error('This industry is not available.');
  if (switchingWorkspace || savingCloudConfig || shuttingDown || updaterInstalling) throw new Error('The workspace backend is busy. Try again shortly.');
  if (workspaces.active()?.industryId === industryId && industryId !== independentIndustry) {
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
    if (industryId === independentIndustry && !(await industryPackages?.resolveInstalledBackend(independentIndustry))) throw new Error('Install a verified Beverage backend first.');
    transitionStarted = true;
    await stopWorkspaceBackend();
    const workspace = workspaces.ensure(industryId);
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
    if (!window) throw new Error('The application window is unavailable.');
    if (app.isPackaged) await window.loadFile(join(__dirname, '../renderer/index.html'), { query: { configureIndustry: industryId } });
    else if (process.env.ELECTRON_RENDERER_URL) {
      const url = new URL(process.env.ELECTRON_RENDERER_URL);
      url.searchParams.set('configureIndustry', industryId);
      await window.loadURL(url.toString());
    } else await window.loadFile(join(__dirname, '../renderer/index.html'), { query: { configureIndustry: industryId } });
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
  let beverageStartupFailed = false;
  try { await startWorkspaceBackend(); }
  catch (error) {
    if (activeWorkspace?.industryId !== independentIndustry) throw error;
    beverageStartupFailed = true;
    console.error('[beverage] workspace startup failed', error);
  }
  if (activeWorkspace && activeWorkspace.industryId !== independentIndustry) {
    const selection = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`).then(response => response.json()) as { industryProfile?: string };
    if (selection.industryProfile && selection.industryProfile !== activeWorkspace.industryId) throw new Error('Workspace database industry does not match its registry.');
    if (!selection.industryProfile) {
      const response = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Role': 'HQ_ADMIN' }, body: JSON.stringify({ industryProfile: activeWorkspace.industryId }) });
      if (!response.ok) throw new Error('Unable to initialize the selected workspace.');
    }
  }
  process.env.LOCAL_API_PORT = String(localApiPort);
  await createWindow();
  if (beverageStartupFailed) {
    dialog.showErrorBox('Beverage workspace unavailable', 'Check the verified package in the launcher before retrying, or choose another workspace.');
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
