export type IndustryId =
  | 'BUILDERS_STOCK_MANAGEMENT'
  | 'SCHOOL_MANAGEMENT'
  | 'BLOCK_FACTORY_MANUFACTURING'
  | 'AGRICULTURE_FARMING_STOCK'
  | 'BEVERAGE_WATER_MANUFACTURING';

export type IndustryPackageManifest = {
  industryId: IndustryId;
  packageName: string;
  packageVersion: string;
  minimumCoreVersion: string;
  supportedOperatingSystems: Array<'windows' | 'macos'>;
  downloadUrl: string | null;
  packageSizeBytes: number | null;
  sha256: string | null;
  signature: { algorithm: 'Ed25519'; value: string | null; publicKeyId: string | null };
  requiredDependencies: string[];
  databaseMigrationVersion: string;
  frontendEntryPoint: string;
  backendEntryPoint: string;
  localDevelopmentSource: string | null;
  releaseStatus: 'LOCAL_SOURCE' | 'COMING_SOON' | 'NOT_PUBLISHED';
};

export type IndustryReleaseAsset = {
  operatingSystem: 'windows' | 'macos' | 'all';
  architecture: 'x64' | 'arm64' | 'all';
  downloadUrl: string;
  packageSizeBytes: number;
  sha256: string;
  archiveFormat: 'tar.gz';
  /** Signed executable metadata for industries that ship a native service. */
  backendRuntime?: {
    kind: 'executable-v1';
    platform: 'win32' | 'darwin';
    architecture: 'x64' | 'arm64';
    entryPoint: string;
    sha256: string;
  };
};

/** Signed release descriptor published beside the package archives. The
 * signature covers every field except `signature`, including all asset hashes.
 */
export type IndustryReleaseManifest = {
  serverEnvelope?: { manifest: Record<string, unknown>; signature: { algorithm: 'Ed25519'; keyId: string; value: string } };
  schemaVersion: 1;
  industryId: Exclude<IndustryId, 'AGRICULTURE_FARMING_STOCK'>;
  industryName: string;
  description: string;
  packageName: string;
  version: string;
  minimumCoreVersion: string;
  releaseDate: string;
  releaseChannel: 'preview' | 'stable';
  availability: 'available';
  migrationVersion: string;
  entryPoint: 'index.html';
  backendEntryPoint: string;
  assets: IndustryReleaseAsset[];
  signature: { algorithm: 'Ed25519'; keyId: string; value: string };
};

export const industryRegistryReleaseApi =
  'https://api.github.com/repos/FerochiDenarius/YenkasaBusinessSuite/releases?per_page=30';

export const trustedIndustrySigningKeys: Record<string, string> = {
  // The matching private key is held outside the repository and must be
  // configured as the INDUSTRY_SIGNING_PRIVATE_KEY GitHub Actions secret.
  'yenkasa-industry-2026-01': `-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAnj1cc6tc89f0hRj8HV7gw5Yj24dezgBzWCmjknDUclE=\n-----END PUBLIC KEY-----\n`,
};

/**
 * Registry metadata shared by the launcher and release tooling. Release URLs,
 * checksums and signatures remain null until a trusted release is published;
 * the development loader resolves supported packages from this repository.
 */
export const industryPackageCatalog: IndustryPackageManifest[] = [
  {
    industryId: 'BUILDERS_STOCK_MANAGEMENT', packageName: 'builders-stock', packageVersion: '0.1.14',
    minimumCoreVersion: '0.1.14', supportedOperatingSystems: ['windows', 'macos'], downloadUrl: null,
    packageSizeBytes: null, sha256: null, signature: { algorithm: 'Ed25519', value: null, publicKeyId: null },
    requiredDependencies: ['yenkasa-core-auth', 'local-sqlite-api', 'sync-outbox'], databaseMigrationVersion: '0006_inventory_restructuring',
    frontendEntryPoint: 'apps/desktop/src/industries/builders-stock/index.ts', backendEntryPoint: 'services/local-api/app/main.py',
    localDevelopmentSource: 'apps/desktop/src/industries/builders-stock', releaseStatus: 'LOCAL_SOURCE',
  },
  {
    industryId: 'SCHOOL_MANAGEMENT', packageName: 'school-management', packageVersion: '0.1.16',
    minimumCoreVersion: '0.1.16', supportedOperatingSystems: ['windows', 'macos'], downloadUrl: null,
    packageSizeBytes: null, sha256: null, signature: { algorithm: 'Ed25519', value: null, publicKeyId: null },
    requiredDependencies: ['yenkasa-core-auth', 'local-sqlite-api', 'sync-outbox'],
    databaseMigrationVersion: '0008_school_management_setup',
    frontendEntryPoint: 'apps/desktop/src/industries/school-management/index.ts',
    backendEntryPoint: 'services/local-api/app/main.py',
    localDevelopmentSource: 'apps/desktop/src/industries/school-management', releaseStatus: 'LOCAL_SOURCE',
  },
  {
    industryId: 'BLOCK_FACTORY_MANUFACTURING', packageName: 'block-factory', packageVersion: '0.1.1',
    minimumCoreVersion: '0.1.1', supportedOperatingSystems: ['windows', 'macos'], downloadUrl: null,
    packageSizeBytes: null, sha256: null, signature: { algorithm: 'Ed25519', value: null, publicKeyId: null },
    requiredDependencies: ['yenkasa-core-auth', 'local-sqlite-api', 'sync-outbox'],
    databaseMigrationVersion: '0007_manufacturing_engine',
    frontendEntryPoint: 'apps/desktop/src/renderer/Dashboard.tsx',
    backendEntryPoint: 'services/local-api/app/main.py',
    localDevelopmentSource: 'apps/desktop/src/renderer', releaseStatus: 'LOCAL_SOURCE',
  },
  {
    industryId: 'AGRICULTURE_FARMING_STOCK', packageName: 'farm-management', packageVersion: '0.1.1',
    minimumCoreVersion: '0.1.1', supportedOperatingSystems: ['windows', 'macos'], downloadUrl: null,
    packageSizeBytes: null, sha256: null, signature: { algorithm: 'Ed25519', value: null, publicKeyId: null },
    requiredDependencies: [], databaseMigrationVersion: '', frontendEntryPoint: '', backendEntryPoint: '',
    localDevelopmentSource: null, releaseStatus: 'COMING_SOON',
  },
  {
    industryId: 'BEVERAGE_WATER_MANUFACTURING', packageName: 'drinks-manufacturing', packageVersion: '0.1.1',
    minimumCoreVersion: '0.1.1', supportedOperatingSystems: ['windows', 'macos'], downloadUrl: null,
    packageSizeBytes: null, sha256: null, signature: { algorithm: 'Ed25519', value: null, publicKeyId: null },
    requiredDependencies: [], databaseMigrationVersion: '', frontendEntryPoint: '', backendEntryPoint: '',
    localDevelopmentSource: null, releaseStatus: 'NOT_PUBLISHED',
  },
];

export function resolveIndustryPackage(manifest: IndustryPackageManifest, mode: 'development' | 'production') {
  if (manifest.releaseStatus === 'COMING_SOON') return { status: 'COMING_SOON' as const, sourcePath: null };
  if (mode === 'development' && manifest.localDevelopmentSource) {
    return { status: 'AVAILABLE_LOCALLY' as const, sourcePath: manifest.localDevelopmentSource };
  }
  if (manifest.downloadUrl && manifest.sha256 && manifest.signature.value && manifest.signature.publicKeyId) {
    return { status: 'DOWNLOAD_REQUIRED' as const, sourcePath: manifest.downloadUrl };
  }
  return { status: 'NOT_PUBLISHED' as const, sourcePath: null };
}
