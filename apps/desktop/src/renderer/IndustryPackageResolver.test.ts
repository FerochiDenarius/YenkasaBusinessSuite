import { describe, expect, it } from 'vitest';
import { industryPackageCatalog, resolveIndustryPackage } from '@yenkasa/industry-registry';

describe('industry package resolver', () => {
  it('loads supported packages from local source in development without downloads', () => {
    const school = industryPackageCatalog.find((item) => item.industryId === 'SCHOOL_MANAGEMENT')!;
    expect(resolveIndustryPackage(school, 'development')).toEqual({
      status: 'AVAILABLE_LOCALLY',
      sourcePath: 'apps/desktop/src/industries/school-management',
    });
  });

  it('does not treat an unpublished package as installable in production', () => {
    const school = industryPackageCatalog.find((item) => item.industryId === 'SCHOOL_MANAGEMENT')!;
    expect(resolveIndustryPackage(school, 'production')).toEqual({ status: 'NOT_PUBLISHED', sourcePath: null });
  });

  it('requires URL, checksum and signature before allowing production download', () => {
    const school = industryPackageCatalog.find((item) => item.industryId === 'SCHOOL_MANAGEMENT')!;
    const signedRelease = {
      ...school,
      downloadUrl: 'https://github.example/releases/school.zip',
      sha256: 'a'.repeat(64),
      signature: { algorithm: 'Ed25519' as const, value: 'signature', publicKeyId: 'release-key-1' },
    };
    expect(resolveIndustryPackage(signedRelease, 'production')).toEqual({
      status: 'DOWNLOAD_REQUIRED',
      sourcePath: 'https://github.example/releases/school.zip',
    });
  });
});
