export {};

import type { IndustryId } from '@yenkasa/industry-registry';
import type { IndustryDiscoveryResult, PackageTransferSnapshot } from '../main/industry-package-manager';

import type { UpdateState } from '../update-types';
import type { SuiteLocale } from '../i18n/locale';
import type { DiscoveredWorkspace, CloudDatabaseInput, CloudDatabaseAssessment } from './database-discovery-types';

declare global {
  interface Window {
    desktopBridge?: {
      updates: {
        state: () => Promise<UpdateState | null>;
        retry: () => Promise<void>;
        install: () => Promise<void>;
        subscribe: (callback: (state: UpdateState) => void) => () => void;
      };
      platform: string;
      architecture: string;
      version: string;
      bundledSchool?: boolean;
      beverageDevelopmentSource?: boolean;
      apiBaseUrl: string;
      language: {
        current: () => SuiteLocale;
        set: (language: SuiteLocale) => Promise<SuiteLocale>;
        subscribe: (callback: (language: SuiteLocale) => void) => () => void;
      };
      workspace: {
        current: () => Promise<{ id: string; industryId: IndustryId; databaseConfigured: boolean; localDatabaseName: string } | null>;
        list: () => Promise<Array<{ id: string; industryId: IndustryId }>>;
        open: (industryId: IndustryId, workspaceId?: string) => Promise<boolean>;
        discoverDatabases: () => Promise<DiscoveredWorkspace[]>;
        useDiscovered: (workspaceId: string) => Promise<boolean>;
        createDatabase: (payload: { industryId: IndustryId; localDatabaseName: string; cloud?: CloudDatabaseInput }) => Promise<{ id: string; opened: boolean }>;
        renameLocalDatabase: (payload: { workspaceId: string; localDatabaseName: string; username: string; password: string }) => Promise<{ ok: boolean; localDatabaseName: string }>;
      };
      print: () => Promise<boolean>;
      exportPdf: (
        requestedPath?: string,
        pageSize?: string,
      ) => Promise<string | null>;
      exportSpreadsheet: (content: string, suggestedName?: string) => Promise<string | null>;
      school: {
        pickLogo: () => Promise<{
          fileName: string;
          size: number;
          dataUrl: string;
        } | null>;
      };
      cloud: {
        getConfig: (id?: string) => Promise<Omit<CloudDatabaseInput, 'databasePassword'> & { localDatabaseName: string; passwordConfigured: boolean; credentialStored?: boolean }>;
        testConfig: (payload: CloudDatabaseInput, id?: string, industryId?: IndustryId) => Promise<CloudDatabaseAssessment & { ok: boolean }>;
        saveConfig: (payload: CloudDatabaseInput, id?: string) => Promise<{ ok: boolean; passwordConfigured: boolean; backendReady?: boolean }>;
        prepareDatabase: (payload: CloudDatabaseInput) => Promise<CloudDatabaseAssessment>;
      };
      industry: {
        available: () => Promise<IndustryDiscoveryResult>;
        installed: () => Promise<Array<{ industryId: IndustryId; version: string; entryPoint: string }>>;
        installationDetails: (industryId: IndustryId) => Promise<{ installLocation: string; requiredBytes: number; availableBytes: number }>;
        download: (industryId: IndustryId) => Promise<void>;
        pauseDownload: () => Promise<void>;
        resumeDownload: () => Promise<void>;
        retryDownload: () => Promise<void>;
        cancelDownload: () => Promise<void>;
        install: (industryId: IndustryId) => Promise<{ version: string; entryPoint: string }>;
        launchInstalled: (industryId: IndustryId, beverageLogin?: 'staff') => Promise<boolean>;
        rollback: (industryId: IndustryId) => Promise<{ version: string; entryPoint: string }>;
        onDownloadProgress: (callback: (snapshot: PackageTransferSnapshot) => void) => () => void;
        onInstallProgress: (callback: (progress: { industryId: IndustryId; step: string; percent: number }) => void) => () => void;
      };
    };
  }
}
