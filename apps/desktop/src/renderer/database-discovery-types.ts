import type { IndustryProfile } from './api';

export type DiscoveredWorkspace = {
  id: string;
  organizationName: string | null;
  organizationId: string | null;
  workspaceId: string | null;
  industryId: IndustryProfile | null;
  databaseName: string | null;
  localDatabaseName?: string | null;
  cloudDatabaseName?: string | null;
  registeredWorkspaceId?: string | null;
  createdAt: string | null;
  localAvailable: boolean;
  cloudAvailable: boolean;
  compatibility: 'compatible' | 'incompatible' | 'unknown';
  status: 'setup_pending' | 'legacy_migration_required' | 'local_and_cloud' | 'local_only' | 'cloud_only' | 'cloud_unavailable' | 'identity_mismatch' | 'incompatible';
  schemaVersion: string | null;
  recordCounts: Record<string, number>;
  recoverableSchool?: boolean;
  selectable: boolean;
  industryIdForSelection: IndustryProfile | null;
  details: string | null;
};

export type CloudDatabaseInput = {
  projectUrl: string;
  projectRef: string;
  databaseHost: string;
  databasePort: number;
  databaseName: string;
  databaseUser: string;
  databasePassword?: string;
};
export type CloudDatabaseAssessment = {
  state: 'connection_failed' | 'database_not_found' | 'database_not_initialized' | 'database_initialized' | 'incompatible_database' | 'ready_for_association';
  compatible: boolean;
  available: boolean;
  message?: string;
};
