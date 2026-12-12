import type { IndustryProfile } from './api';

export type DiscoveredWorkspace = {
  id: string;
  organizationName: string | null;
  organizationId: string | null;
  workspaceId: string | null;
  industryId: IndustryProfile | null;
  databaseName: string | null;
  createdAt: string | null;
  localAvailable: boolean;
  cloudAvailable: boolean;
  compatibility: 'compatible' | 'incompatible' | 'unknown';
  status: 'local_and_cloud' | 'local_only' | 'cloud_only' | 'cloud_unavailable' | 'identity_mismatch' | 'incompatible';
  schemaVersion: string | null;
  recordCounts: Record<string, number>;
  selectable: boolean;
  industryIdForSelection: IndustryProfile | null;
  details: string | null;
};
