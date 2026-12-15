import type { CloudDatabaseInput } from '../renderer/database-discovery-types';
import { contextBridge, ipcRenderer } from 'electron';
import type { IndustryId } from '@yenkasa/industry-registry';
import type { IndustryDiscoveryResult, PackageTransferSnapshot } from '../main/industry-package-manager';

import type { UpdateState } from '../update-types';
import { installDomLanguage } from '../i18n/dom-language';
import { isSuiteLocale, type SuiteLocale } from '../i18n/locale';

const releaseInfo = ipcRenderer.sendSync('desktop:release-info') as { version: string; bundledSchool: boolean; beverageDevelopmentSource: boolean; apiBaseUrl: string; language?: SuiteLocale };
let selectedLanguage: SuiteLocale = isSuiteLocale(releaseInfo.language) ? releaseInfo.language : 'en';
const languageSubscribers = new Set<(language: SuiteLocale) => void>();
const updateLanguage = installDomLanguage(selectedLanguage, language => ipcRenderer.invoke('desktop:language:set', language));
ipcRenderer.on('desktop:language:changed', (_event, language: unknown) => {
  if (!isSuiteLocale(language)) return;
  selectedLanguage = language;
  updateLanguage(language);
  for (const subscriber of languageSubscribers) subscriber(language);
});

contextBridge.exposeInMainWorld('desktopBridge', {
  beverage: {
    catalog: (operation: string, branchId: string, payload: Record<string, unknown>, session: string) => ipcRenderer.invoke('beverage:catalog', operation, branchId, payload, session),
    subscription: (operation: string, payload: Record<string, unknown>, session: string) => ipcRenderer.invoke('beverage:subscription', operation, payload, session),
    setup: (operation: string, payload: Record<string, unknown>, ownerSession = '') => ipcRenderer.invoke('beverage:setup', operation, payload, ownerSession),
    auth: (operation: 'login' | 'owner-login' | 'logout' | 'introspect' | 'activation-status' | 'activate-device', payload: Record<string, unknown>) => ipcRenderer.invoke('beverage:auth', operation, payload),
  },
  updates: {
    state: () => ipcRenderer.invoke('updates:state') as Promise<UpdateState | null>,
    retry: () => ipcRenderer.invoke('updates:retry'),
    install: () => ipcRenderer.invoke('updates:install'),
    subscribe: (callback: (state: UpdateState) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, state: UpdateState) => callback(state);
      ipcRenderer.on('updates:state', listener);
      return () => ipcRenderer.removeListener('updates:state', listener);
    },
  },
  platform: process.platform,
  architecture: process.arch,
  version: releaseInfo.version,
  bundledSchool: releaseInfo.bundledSchool,
  beverageDevelopmentSource: releaseInfo.beverageDevelopmentSource,
  apiBaseUrl: releaseInfo.apiBaseUrl,
  language: {
    current: () => selectedLanguage,
    set: (language: SuiteLocale) => ipcRenderer.invoke('desktop:language:set', language) as Promise<SuiteLocale>,
    subscribe: (callback: (language: SuiteLocale) => void) => {
      languageSubscribers.add(callback);
      return () => languageSubscribers.delete(callback);
    },
  },
  print: () => ipcRenderer.invoke('desktop:print'),
  exportPdf: (requestedPath?: string, pageSize?: string) =>
    ipcRenderer.invoke('desktop:export-pdf', requestedPath, pageSize),
  exportSpreadsheet: (content: string, suggestedName?: string) =>
    ipcRenderer.invoke('desktop:export-spreadsheet', content, suggestedName),
  school: {
    pickLogo: () => ipcRenderer.invoke('school:pick-logo') as Promise<{
      fileName: string;
      size: number;
      dataUrl: string;
    } | null>,
  },
  cloud: {
    getConfig: (id?: string) => ipcRenderer.invoke('cloud:get-config', id),
    testConfig: (payload: CloudDatabaseInput, id?: string, industryId?: IndustryId) => ipcRenderer.invoke('cloud:test-config', payload, id, industryId),
    saveConfig: (payload: CloudDatabaseInput, id?: string) => ipcRenderer.invoke('cloud:save-config', payload, id),
    prepareDatabase: (payload: CloudDatabaseInput) => ipcRenderer.invoke('cloud:prepare-database', payload),
  },
  workspace: {
    current: () => ipcRenderer.invoke('workspace:current'),
    list: () => ipcRenderer.invoke('workspace:list'),
    open: (industryId: IndustryId, workspaceId?: string) => ipcRenderer.invoke('workspace:open', industryId, workspaceId) as Promise<boolean>,
    discoverDatabases: () => ipcRenderer.invoke('database:discover'),
    useDiscovered: (workspaceId: string) => ipcRenderer.invoke('database:use', workspaceId) as Promise<boolean>,
    createDatabase: (payload: { industryId: IndustryId; localDatabaseName: string; cloud?: CloudDatabaseInput }) =>
      ipcRenderer.invoke('database:create-workspace', payload),
    renameLocalDatabase: (payload: { workspaceId: string; localDatabaseName: string; username: string; password: string }) =>
      ipcRenderer.invoke('database:rename-local', payload),
  },
  industry: {
    available: () => ipcRenderer.invoke('industry:available') as Promise<IndustryDiscoveryResult>,
    installed: () => ipcRenderer.invoke('industry:installed') as Promise<Array<{ industryId: IndustryId; version: string; entryPoint: string }>>,
    installationDetails: (industryId: IndustryId) => ipcRenderer.invoke('industry:installation-details', industryId) as Promise<{ installLocation: string; requiredBytes: number; availableBytes: number }>,
    download: (industryId: IndustryId) => ipcRenderer.invoke('industry:download', industryId) as Promise<void>,
    pauseDownload: () => ipcRenderer.invoke('industry:pause-download') as Promise<void>,
    resumeDownload: () => ipcRenderer.invoke('industry:resume-download') as Promise<void>,
    retryDownload: () => ipcRenderer.invoke('industry:retry-download') as Promise<void>,
    cancelDownload: () => ipcRenderer.invoke('industry:cancel-download') as Promise<void>,
    install: (industryId: IndustryId) => ipcRenderer.invoke('industry:install', industryId) as Promise<{ version: string; entryPoint: string }>,
    launchInstalled: (industryId: IndustryId, beverageLogin?: 'staff') =>
      ipcRenderer.invoke('industry:launch-installed', industryId, beverageLogin) as Promise<boolean>,
    rollback: (industryId: IndustryId) => ipcRenderer.invoke('industry:rollback', industryId) as Promise<{ version: string; entryPoint: string }>,
    onDownloadProgress: (callback: (snapshot: PackageTransferSnapshot) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, snapshot: PackageTransferSnapshot) => callback(snapshot);
      ipcRenderer.on('industry:download-progress', listener);
      return () => ipcRenderer.removeListener('industry:download-progress', listener);
    },
    onInstallProgress: (callback: (progress: { industryId: IndustryId; step: string; percent: number }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, progress: { industryId: IndustryId; step: string; percent: number }) => callback(progress);
      ipcRenderer.on('industry:install-progress', listener);
      return () => ipcRenderer.removeListener('industry:install-progress', listener);
    },
  },
});
