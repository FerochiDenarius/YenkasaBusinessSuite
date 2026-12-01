export {};

import type { IndustryId, IndustryReleaseManifest } from '@yenkasa/industry-registry';
import type { PackageTransferSnapshot } from '../main/industry-package-manager';

declare global {
  interface Window {
    desktopBridge?: {
      platform: string;
      architecture: string;
      version: string;
      apiBaseUrl: string;
      workspace: {
        current: () => Promise<{ id: string; industryId: IndustryId; databaseConfigured: boolean } | null>;
        list: () => Promise<Array<{ id: string; industryId: IndustryId }>>;
        open: (industryId: IndustryId) => Promise<boolean>;
      };
      print: () => Promise<boolean>;
      exportPdf: (
        requestedPath?: string,
        pageSize?: string,
      ) => Promise<string | null>;
      school: {
        pickLogo: () => Promise<{
          fileName: string;
          size: number;
          dataUrl: string;
        } | null>;
      };
      cloud: {
        getConfig: () => Promise<{
          projectUrl: string;
          projectRef: string;
          databaseHost: string;
          databasePort: number;
          databaseName: string;
          databaseUser: string;
          passwordConfigured: boolean;
        }>;
        testConfig: (payload: {
          projectUrl: string;
          projectRef: string;
          databaseHost: string;
          databasePort: number;
          databaseName: string;
          databaseUser: string;
          databasePassword?: string;
        }) => Promise<{ ok: boolean }>;
        saveConfig: (payload: {
          projectUrl: string;
          projectRef: string;
          databaseHost: string;
          databasePort: number;
          databaseName: string;
          databaseUser: string;
          databasePassword?: string;
        }) => Promise<{ ok: boolean; passwordConfigured: boolean }>;
      };
      industry: {
        available: () => Promise<IndustryReleaseManifest[]>;
        installed: () => Promise<Array<{ industryId: IndustryId; version: string; entryPoint: string }>>;
        installationDetails: (industryId: IndustryId) => Promise<{ installLocation: string; requiredBytes: number; availableBytes: number }>;
        download: (industryId: IndustryId) => Promise<void>;
        pauseDownload: () => Promise<void>;
        resumeDownload: () => Promise<void>;
        retryDownload: () => Promise<void>;
        cancelDownload: () => Promise<void>;
        install: (industryId: IndustryId) => Promise<{ version: string; entryPoint: string }>;
        launchInstalled: (industryId: IndustryId) => Promise<boolean>;
        rollback: (industryId: IndustryId) => Promise<{ version: string; entryPoint: string }>;
        onDownloadProgress: (callback: (snapshot: PackageTransferSnapshot) => void) => () => void;
        onInstallProgress: (callback: (progress: { industryId: IndustryId; step: string; percent: number }) => void) => () => void;
      };
    };
  }
}
