import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign, verify } from 'node:crypto';
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { ExecutableIndustryRuntime } from './executable-industry-runtime';
import { canonicalIndustryJson, IndustryPackageManager } from './industry-package-manager';
import { isBackendDescriptor } from './industry-backend-package';

const industryId = 'BEVERAGE_WATER_MANUFACTURING';
const suiteRoot = fileURLToPath(new URL('../../../../', import.meta.url));
const require = createRequire(import.meta.url);
const { version: packageVersion } = require('../../package.json') as { version: string };
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

it('authenticates the Beverage release, installs it, and validates the installed executable', async () => {
  const root = await mkdtemp(join(tmpdir(), 'yenkasa-beverage-install-'));
  const nativeRuntime = process.env.BEVERAGE_RUNTIME_PATH;
  const nativeFrontend = process.env.BEVERAGE_FRONTEND_PATH;
  const platform = nativeRuntime ? process.platform : 'win32';
  const architecture = nativeRuntime ? process.arch : 'x64';
  const output = process.env.BEVERAGE_ARCHIVE_OUTPUT ?? join(root, 'output');
  const name = `drinks-manufacturing-${packageVersion}-${platform}-${architecture}.tar.gz`;
  try {
    if (nativeRuntime && !nativeFrontend) throw new Error('BEVERAGE_FRONTEND_PATH is required with a native runtime');
    const frontend = nativeFrontend ? resolve(nativeFrontend) : join(root, 'frontend');
    const runtimePath = nativeRuntime ? resolve(nativeRuntime) : join(root, 'runtime-fixture');
    if (!nativeRuntime) {
      await mkdir(frontend);
      await writeFile(join(frontend, 'index.html'), '<script type="module" src="./main.js"></script>');
      await writeFile(join(frontend, 'main.js'), 'console.log("fixture")');
      await writeFile(runtimePath, 'local archive fixture');
    }
    execFileSync(process.execPath, ['scripts/build_industry_package.mjs', industryId, output, frontend,
      runtimePath, platform, architecture], { cwd: suiteRoot, stdio: 'inherit' });
    const bytes = await readFile(join(output, name));
    const backendRuntime = JSON.parse(await readFile(join(output, `drinks-manufacturing-${platform}-${architecture}.backend.json`), 'utf8'));
    const { version: coreVersion } = JSON.parse(await readFile(join(suiteRoot, 'apps/desktop/package.json'), 'utf8'));
    const keys = generateKeyPairSync('ed25519');
    const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const manifest = {
      schemaVersion: 1, id: 'f'.repeat(32), environment: 'staging', application: 'business-suite',
      industry: 'water-drinks-manufacturing', version: packageVersion, minimumCoreVersion: coreVersion,
      channel: 'beta', os: platform === 'win32' ? 'windows' : 'macos', arch: architecture,
      filename: name, size: bytes.length, sha256: digest(bytes), backendRuntime,
      notes: '', mandatorySecurityUpdate: false,
    };
    const envelope = (content: Record<string, unknown>) => ({ manifest: content, signature: {
      algorithm: 'Ed25519', keyId: 'yenkasa-staging-2026-12-r2',
      value: sign(null, Buffer.from(canonicalIndustryJson(content)), keys.privateKey).toString('base64'),
    } });
    const verified = envelope(manifest);
    let offered: ReturnType<typeof envelope> = { ...verified, manifest: { ...manifest, notes: 'modified' } };
    const fetchImpl: typeof fetch = async (input) => {
      const url = new URL(String(input));
      if (url.pathname === '/v1/check') {
        return Response.json({ update: url.searchParams.get('industry') === 'water-drinks-manufacturing' ? offered : null });
      }
      if (url.pathname === '/v1/packages/' + manifest.id) return new Response(Uint8Array.from(bytes));
      return Response.json([]);
    };
    const options = { rootPath: join(root, 'suite'), platform, architecture, coreVersion, fetchImpl, onProgress: () => undefined };
    const manager = new IndustryPackageManager({ ...options, stagingPublicKey: publicKey });
    expect((await manager.discoverPackages()).statuses[industryId]?.status).toBe('verification-failed');
    const withoutRuntime: Record<string, unknown> = { ...manifest };
    delete withoutRuntime.backendRuntime;
    offered = envelope(withoutRuntime);
    expect((await manager.discoverPackages()).statuses[industryId]?.status).toBe('verification-failed');
    offered = verified;
    const defaultTrust = new IndustryPackageManager(options);
    expect((await defaultTrust.discoverPackages()).statuses[industryId]?.status).toBe('verification-failed');
    expect((await manager.discoverPackages()).statuses[industryId]?.status).toBe('available');
    await manager.beginDownload(industryId);
    const packageInfo = await manager.installDownloadedPackage(industryId, () => undefined);
    expect(await readFile(packageInfo.entryPoint, 'utf8')).toContain('type="module"');
    const executable = (await manager.resolveInstalledBackend(industryId))!;
    expect(digest(await readFile(executable))).toBe(backendRuntime.sha256);

    const directPayload = {
      schemaVersion: 1 as const, industryId, industryName: 'Beverage and Water Manufacturing',
      description: 'Staging signing fixture', packageName: 'drinks-manufacturing', version: packageVersion,
      minimumCoreVersion: coreVersion, releaseDate: new Date().toISOString(), releaseChannel: 'preview' as const,
      availability: 'available' as const, migrationVersion: '0006_cloud_delivery', entryPoint: 'index.html' as const,
      backendEntryPoint: 'migrations/README.md', assets: [{ operatingSystem: platform === 'win32' ? 'windows' as const : 'macos' as const,
        architecture: architecture as 'x64' | 'arm64', downloadUrl: `https://github.com/example/${name}`,
        packageSizeBytes: bytes.length, sha256: digest(bytes), archiveFormat: 'tar.gz' as const, backendRuntime }],
    };
    const directManifest = { ...directPayload, signature: { algorithm: 'Ed25519' as const, keyId: 'test-release-key',
      value: sign(null, Buffer.from(canonicalIndustryJson(directPayload)), keys.privateKey).toString('base64') } };
    expect(verify(null, Buffer.from(canonicalIndustryJson(directPayload)), keys.publicKey, Buffer.from(directManifest.signature.value, 'base64'))).toBe(true);
    expect(isBackendDescriptor(backendRuntime, platform, architecture)).toBe(true);
    const directFetch: typeof fetch = async (input) => {
      const url = new URL(String(input));
      if (url.pathname === '/releases') return Response.json([{ tag_name: 'industry-packages-staging-test', prerelease: true,
        assets: [{ name: 'industry-registry.json', browser_download_url: 'https://github.com/example/industry-registry.json' }] }]);
      if (url.pathname.endsWith('/industry-registry.json')) return Response.json({ schemaVersion: 1, packages: [directManifest] });
      if (url.pathname.endsWith(`/${name}`)) return new Response(Uint8Array.from(bytes));
      return Response.json([]);
    };
    const directManager = new IndustryPackageManager({ ...options, rootPath: join(root, 'direct-release'), fetchImpl: directFetch,
      releaseApiUrl: 'https://api.github.com/releases', trustedKeys: { 'test-release-key': publicKey } });
    const directDiscovery = await directManager.discoverPackages();
    expect(directDiscovery.statuses[industryId]).toMatchObject({ status: 'available' });
    await directManager.beginDownload(industryId);
    await directManager.installDownloadedPackage(industryId, () => undefined);
    const directExecutable = (await directManager.resolveInstalledBackend(industryId))!;
    expect(digest(await readFile(directExecutable))).toBe(backendRuntime.sha256);

    if (nativeRuntime) {
      const workspace = { id: 'native-beverage-acceptance', industryId, dataDirectory: join(root, 'workspace') };
      await mkdir(workspace.dataDirectory);
      const runtime = new ExecutableIndustryRuntime(async () => (await manager.resolveInstalledBackend(industryId))!, 180_000, {
        YENKASA_IDENTITY_AUTHORITY_PORT: '1', YENKASA_IDENTITY_AUTHORITY_TOKEN: 'f'.repeat(64),
      });
      try {
        const endpoint = await runtime.start(workspace);
        expect(endpoint).toMatchObject({ workspaceId: workspace.id, industryId });
        expect((await fetch(`http://127.0.0.1:${endpoint.port}/health`)).status).toBe(401);
      } finally {
        await runtime.stop();
      }
      const python = process.platform === 'win32' ? 'python' : 'python3';
      const revisions = JSON.parse(execFileSync(python, ['-c', `
import glob,json,sqlite3,sys
result=[]
for path in glob.glob(sys.argv[1]+'/services/*/service.db'):
    with sqlite3.connect(path) as db:
        result.extend(row[0] for row in db.execute('select version_num from alembic_version'))
print(json.dumps(result))
`, workspace.dataDirectory], { encoding: 'utf8' })) as string[];
      expect(revisions).toHaveLength(9);
      expect(new Set(revisions)).toEqual(new Set(['0006_cloud_delivery']));
      const reopened = new ExecutableIndustryRuntime(async () => (await manager.resolveInstalledBackend(industryId))!, 180_000, {
        YENKASA_IDENTITY_AUTHORITY_PORT: '1', YENKASA_IDENTITY_AUTHORITY_TOKEN: 'f'.repeat(64),
      });
      try {
        expect(await reopened.start(workspace)).toMatchObject({ workspaceId: workspace.id, industryId });
      } finally {
        await reopened.stop();
      }
    }
    await appendFile(executable, 'modified');
    await expect(manager.resolveInstalledBackend(industryId)).rejects.toThrow('checksum mismatch');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 300_000);
