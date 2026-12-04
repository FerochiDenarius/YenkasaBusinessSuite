import { createServer, type Server } from 'node:http';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as tar from 'tar';
import { afterEach, describe, expect, it } from 'vitest';
import { canonicalIndustryJson, IndustryPackageManager } from './industry-package-manager';
import type { IndustryReleaseManifest } from '@yenkasa/industry-registry';

describe('IndustryPackageManager', () => {
  let root = '';
  let server: Server | undefined;

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    if (root) await rm(root, { recursive: true, force: true });
    server = undefined;
    root = '';
  });

  it('downloads, verifies, safely extracts and registers a signed industry bundle', async () => {
    root = await mkdtemp(join(tmpdir(), 'yenkasa-package-test-'));
    const archive = await makePackage(root);
    const archiveBytes = await readFile(archive);
    let packageBytes = archiveBytes;
    let largePackageBytes = Buffer.alloc(0);
    let resumedFrom = 0;
    let registry: unknown = null;
    server = createServer((request, response) => {
      if (request.url === '/releases') {
        response.setHeader('content-type', 'application/json');
        response.end(JSON.stringify([{ prerelease: true, tag_name: 'industry-packages-test', assets: [{ name: 'industry-registry.json', browser_download_url: `http://127.0.0.1:${(server!.address() as { port: number }).port}/registry.json` }] }]));
        return;
      }
      if (request.url === '/registry.json') { response.setHeader('content-type', 'application/json'); response.end(JSON.stringify(registry)); return; }
      if (request.url === '/package.tar.gz') {
        const range = request.headers.range;
        const offset = range ? Number(range.match(/bytes=(\d+)-/)?.[1] ?? 0) : 0;
        response.statusCode = offset ? 206 : 200;
        if (offset) response.setHeader('content-range', `bytes ${offset}-${packageBytes.length - 1}/${packageBytes.length}`);
        response.setHeader('content-length', packageBytes.length - offset);
        response.end(packageBytes.subarray(offset));
        return;
      }
      if (request.url === '/large.tar.gz') {
        const offset = Number(request.headers.range?.match(/bytes=(\d+)-/)?.[1] ?? 0);
        resumedFrom = Math.max(resumedFrom, offset);
        response.statusCode = offset ? 206 : 200;
        if (offset) response.setHeader('content-range', `bytes ${offset}-${largePackageBytes.length - 1}/${largePackageBytes.length}`);
        response.setHeader('content-length', largePackageBytes.length - offset);
        let cursor = offset;
        const timer = setInterval(() => {
          if (response.destroyed) { clearInterval(timer); return; }
          const next = Math.min(cursor + 128 * 1024, largePackageBytes.length);
          response.write(largePackageBytes.subarray(cursor, next));
          cursor = next;
          if (cursor >= largePackageBytes.length) { clearInterval(timer); response.end(); }
        }, 15);
        response.on('close', () => clearInterval(timer));
        return;
      }
      response.statusCode = 404; response.end();
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    const releasesUrl = `http://127.0.0.1:${port}/releases`;
    const manifestWithServerUrl = signManifestForUrl(archiveBytes, `http://127.0.0.1:${port}/package.tar.gz`);
    registry = { schemaVersion: 1, generatedAt: new Date().toISOString(), releaseTag: 'industry-packages-test', packages: [manifestWithServerUrl] };

    const progress: string[] = [];
    const manager = new IndustryPackageManager({
      rootPath: join(root, 'user-data'), platform: 'darwin', architecture: 'x64', coreVersion: '1.0.0',
      releaseApiUrl: releasesUrl, trustedKeys: { test: createKeyPublicPem() }, allowedDownloadHosts: new Set(['127.0.0.1']),
      onProgress: (snapshot) => progress.push(snapshot.state),
    });
    await manager.beginDownload('SCHOOL_MANAGEMENT');
    expect(progress).toContain('complete');
    const stages: string[] = [];
    const installed = await manager.installDownloadedPackage('SCHOOL_MANAGEMENT', (stage) => stages.push(stage));
    expect(installed.version).toBe('0.1.0');
    expect(stages.at(-1)).toBe('Registering installed industry package');
    expect(await readFile(installed.entryPoint, 'utf8')).toContain('Yenkasa School Management');
    expect((await manager.installedPackages()).map((item) => item.industryId)).toEqual(['SCHOOL_MANAGEMENT']);

    const bundledManager = new IndustryPackageManager({
      rootPath: join(root, 'user-data'), platform: 'darwin', architecture: 'x64', coreVersion: '1.0.0',
      schoolBaseline: '0.1.3', releaseApiUrl: releasesUrl, trustedKeys: { test: createKeyPublicPem() },
      allowedDownloadHosts: new Set(['127.0.0.1']), onProgress: () => undefined,
    });
    expect(await bundledManager.installedPackages()).toEqual([]);
    expect(await bundledManager.availablePackages()).toEqual([]);

    const updateArchive = await makePackage(root, 0, '0.2.0');
    const updateBytes = await readFile(updateArchive);
    registry = { schemaVersion: 1, generatedAt: new Date().toISOString(), releaseTag: 'industry-packages-test', packages: [signManifestForUrl(updateBytes, `http://127.0.0.1:${port}/package.tar.gz`, '0.2.0')] };
    packageBytes = updateBytes;
    await manager.beginDownload('SCHOOL_MANAGEMENT');
    const update = await manager.installDownloadedPackage('SCHOOL_MANAGEMENT', () => undefined);
    expect(update.version).toBe('0.2.0');
    expect((await bundledManager.installedPackages())[0]?.version).toBe('0.2.0');
    expect((await manager.rollbackInstalledPackage('SCHOOL_MANAGEMENT')).version).toBe('0.1.0');

    const largeArchive = await makePackage(root, 6 * 1024 * 1024);
    largePackageBytes = await readFile(largeArchive);
    registry = { schemaVersion: 1, generatedAt: new Date().toISOString(), releaseTag: 'industry-packages-test', packages: [signManifestForUrl(largePackageBytes, `http://127.0.0.1:${port}/large.tar.gz`)] };
    const resumeProgress: Array<{ state: string; bytes: number }> = [];
    const resumeManager = new IndustryPackageManager({ rootPath: join(root, 'resume-data'), platform: 'darwin', architecture: 'x64', coreVersion: '1.0.0', releaseApiUrl: releasesUrl, trustedKeys: { test: createKeyPublicPem() }, allowedDownloadHosts: new Set(['127.0.0.1']), onProgress: (snapshot) => resumeProgress.push({ state: snapshot.state, bytes: snapshot.transferredBytes }) });
    const firstTransfer = resumeManager.beginDownload('SCHOOL_MANAGEMENT');
    await waitUntil(() => resumeProgress.some((item) => item.state === 'downloading' && item.bytes > 0), 5000);
    await resumeManager.pauseDownload();
    await firstTransfer;
    expect(resumeProgress.some((item) => item.state === 'paused')).toBe(true);
    await resumeManager.resumeDownload();
    expect(resumeProgress.at(-1)?.state).toBe('complete');
    expect(resumedFrom).toBeGreaterThan(0);

    // A same-length byte change is rejected by the signed checksum before extraction.
    registry = { schemaVersion: 1, generatedAt: new Date().toISOString(), releaseTag: 'industry-packages-test', packages: [signManifestForUrl(archiveBytes, `http://127.0.0.1:${port}/package.tar.gz`)] };
    packageBytes = Buffer.from(archiveBytes);
    packageBytes[packageBytes.length - 1] ^= 0xff;
    const corruptManager = new IndustryPackageManager({ rootPath: join(root, 'corrupt-data'), platform: 'darwin', architecture: 'x64', coreVersion: '1.0.0', releaseApiUrl: releasesUrl, trustedKeys: { test: createKeyPublicPem() }, allowedDownloadHosts: new Set(['127.0.0.1']), onProgress: (snapshot) => progress.push(snapshot.state) });
    await corruptManager.beginDownload('SCHOOL_MANAGEMENT');
    expect(progress.at(-1)).toBe('failed');
    await expect(corruptManager.installDownloadedPackage('SCHOOL_MANAGEMENT', () => undefined)).rejects.toThrow(/completed, verified package/);

    const invalidSignature = signManifestForUrl(archiveBytes, `http://127.0.0.1:${port}/package.tar.gz`);
    invalidSignature.signature.value = Buffer.from('invalid-signature').toString('base64');
    registry = { schemaVersion: 1, generatedAt: new Date().toISOString(), releaseTag: 'industry-packages-test', packages: [invalidSignature] };
    await expect(corruptManager.beginDownload('SCHOOL_MANAGEMENT')).rejects.toThrow(/No signed release/);
  });
});

const keyPair = generateKeyPairSync('ed25519');
function createKeyPublicPem() { return keyPair.publicKey.export({ type: 'spki', format: 'pem' }).toString(); }

async function makePackage(root: string, largePayloadBytes = 0, version = '0.1.0') {
  const stage = join(root, 'stage'); const packageDir = join(stage, 'school-management');
  await mkdir(packageDir, { recursive: true });
  await writeFile(join(packageDir, 'index.html'), '<html><title>Yenkasa School Management</title></html>');
  await writeFile(join(packageDir, 'industry-package.json'), JSON.stringify({ industryId: 'SCHOOL_MANAGEMENT', version, entryPoint: 'index.html' }));
  if (largePayloadBytes) await writeFile(join(packageDir, 'payload.bin'), randomBytes(largePayloadBytes));
  const archive = join(root, 'school.tar.gz');
  await tar.c({ file: archive, cwd: stage, gzip: true, portable: true }, ['school-management']);
  return archive;
}

async function waitUntil(predicate: () => boolean, timeoutMs: number) {
  const expires = Date.now() + timeoutMs;
  while (!predicate() && Date.now() < expires) await new Promise((resolve) => setTimeout(resolve, 20));
  if (!predicate()) throw new Error('Timed out waiting for package download progress.');
}

function signManifestForUrl(bytes: Buffer, url: string, version = '0.1.0'): IndustryReleaseManifest {
  const base = {
    schemaVersion: 1 as const, industryId: 'SCHOOL_MANAGEMENT' as const, industryName: 'School Management', description: 'Test school package.', packageName: 'school-management', version, minimumCoreVersion: '0.1.0', releaseDate: new Date().toISOString(), releaseChannel: 'preview' as const, availability: 'available' as const, migrationVersion: '0008_school_management_setup', entryPoint: 'index.html' as const, backendEntryPoint: 'migrations/README.md',
    assets: [{ operatingSystem: 'all' as const, architecture: 'all' as const, downloadUrl: url, packageSizeBytes: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex'), archiveFormat: 'tar.gz' as const }],
  };
  return { ...base, signature: { algorithm: 'Ed25519', keyId: 'test', value: sign(null, Buffer.from(canonicalIndustryJson(base)), keyPair.privateKey).toString('base64') } };
}
