import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as tar from 'tar';

export const BEVERAGE_ID = 'BEVERAGE_WATER_MANUFACTURING';
export const BEVERAGE_NAME = 'Beverage and Water Manufacturing';
export const BEVERAGE_PACKAGE = 'drinks-manufacturing';
export const BEVERAGE_VERSION = '0.1.19';
export const BEVERAGE_MIGRATION = '0006_cloud_delivery';
export const TRUSTED_KEY_ID = 'yenkasa-industry-2026-01';
const MAX_ARCHIVE_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_EXTRACTED_BYTES = 3 * 1024 * 1024 * 1024;

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  return JSON.stringify(value);
}

export async function verifyBeverageArtifacts(directory) {
  const expected = [
    ['win32', 'x64', 'windows', 'x64'],
    ['darwin', 'x64', 'macos', 'x64'],
    ['darwin', 'arm64', 'macos', 'arm64'],
  ];
  const files = (await readdir(directory)).filter((name) => name !== 'industry-registry.base.json' && name !== 'SHA256SUMS.txt');
  const result = [];
  for (const [platform, architecture, operatingSystem, manifestArchitecture] of expected) {
    const archiveName = `${BEVERAGE_PACKAGE}-${BEVERAGE_VERSION}-${platform}-${architecture}.tar.gz`;
    const descriptorName = `${BEVERAGE_PACKAGE}-${platform}-${architecture}.backend.json`;
    const archivePath = join(directory, archiveName);
    const sidecarPath = join(directory, descriptorName);
    const [archiveInfo, sidecar] = await Promise.all([stat(archivePath), readFile(sidecarPath, 'utf8').then(JSON.parse)]);
    if (!archiveInfo.isFile() || archiveInfo.size < 1 || archiveInfo.size > MAX_ARCHIVE_BYTES) throw new Error(`Missing, empty, or oversized package archive: ${archiveName}`);
    const descriptor = validateRuntimeDescriptor(sidecar, platform, architecture);
    const scratch = await mkdtemp(join(tmpdir(), 'beverage-artifact-'));
    try {
      const entries = [];
      let extractedBytes = 0;
      await tar.t({ file: archivePath, strict: true, onentry: (entry) => {
        if (!['File', 'Directory'].includes(entry.type) || entry.path.startsWith('/') || entry.path.split('/').includes('..')) {
          throw new Error(`Unsafe package archive entry in ${archiveName}`);
        }
        if (entry.path !== BEVERAGE_PACKAGE && !entry.path.startsWith(`${BEVERAGE_PACKAGE}/`)) throw new Error(`Unexpected path in package archive ${archiveName}`);
        entries.push(entry.path);
        extractedBytes += entry.size;
        if (entries.length > 100_000 || extractedBytes > MAX_EXTRACTED_BYTES || entry.size > 512 * 1024 * 1024) {
          throw new Error(`Package archive exceeds safe extraction limits: ${archiveName}`);
        }
      } });
      if (!entries.includes(`${BEVERAGE_PACKAGE}/industry-package.json`) || !entries.includes(`${BEVERAGE_PACKAGE}/index.html`) ||
          !entries.includes(`${BEVERAGE_PACKAGE}/${descriptor.entryPoint}`)) throw new Error(`Archive metadata is incomplete: ${archiveName}`);
      await tar.x({ file: archivePath, cwd: scratch, strict: true });
      const packageRoot = join(scratch, BEVERAGE_PACKAGE);
      const packageInfo = JSON.parse(await readFile(join(packageRoot, 'industry-package.json'), 'utf8'));
      if (packageInfo.schemaVersion !== 1 || packageInfo.industryId !== BEVERAGE_ID || packageInfo.packageName !== BEVERAGE_PACKAGE ||
          packageInfo.version !== BEVERAGE_VERSION || packageInfo.migrationVersion !== BEVERAGE_MIGRATION || packageInfo.entryPoint !== 'index.html' ||
          packageInfo.backendEntryPoint !== 'migrations/README.md') throw new Error(`Industry package metadata mismatch: ${archiveName}`);
      const html = await readFile(join(packageRoot, 'index.html'), 'utf8');
      if (!/<script\b[^>]*type=["']module["']/i.test(html)) throw new Error(`Built Beverage frontend is missing: ${archiveName}`);
      const runtimeHash = await hashFile(join(packageRoot, descriptor.entryPoint));
      if (runtimeHash !== descriptor.sha256) throw new Error(`Backend runtime checksum mismatch: ${archiveName}`);
      if (platform === 'darwin' && !((await stat(join(packageRoot, descriptor.entryPoint))).mode & 0o100)) {
        throw new Error(`macOS backend runtime is not executable: ${archiveName}`);
      }
      result.push({ archiveName, archivePath, descriptor, packageInfo, operatingSystem, architecture: manifestArchitecture, packageSizeBytes: archiveInfo.size, sha256: await hashFile(archivePath) });
    } finally { await rm(scratch, { recursive: true, force: true }); }
  }
  const expectedFiles = expected.flatMap(([platform, architecture]) => [
    `${BEVERAGE_PACKAGE}-${BEVERAGE_VERSION}-${platform}-${architecture}.tar.gz`,
    `${BEVERAGE_PACKAGE}-${platform}-${architecture}.backend.json`,
  ]).sort();
  if (JSON.stringify(files.sort()) !== JSON.stringify(expectedFiles)) throw new Error('Artifact directory must contain exactly the three platform archives and their runtime descriptors.');
  return result;
}

export function buildSignedBeverageRegistry({ baseRegistry, assets, releaseTag, runId, repository, privateKeyPem, trustedPublicKeyPem, keyId = TRUSTED_KEY_ID, generatedAt = new Date().toISOString() }) {
  if (keyId !== TRUSTED_KEY_ID) throw new Error(`Untrusted signing key ID: ${keyId}`);
  const privateKey = createPrivateKey(privateKeyPem);
  const trusted = createPublicKey(trustedPublicKeyPem);
  if (createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).toString('base64') !== trusted.export({ type: 'spki', format: 'der' }).toString('base64')) {
    throw new Error(`Signing private key does not match embedded trust key ${keyId}.`);
  }
  if (!baseRegistry || baseRegistry.schemaVersion !== 1 || !Array.isArray(baseRegistry.packages)) throw new Error('Base industry registry is invalid.');
  for (const entry of baseRegistry.packages) {
    if (!entry?.signature?.value || entry.signature.algorithm !== 'Ed25519' || entry.signature.keyId !== keyId ||
        !verify(null, Buffer.from(canonicalJson(withoutSignature(entry))), trusted, Buffer.from(entry.signature.value, 'base64'))) {
      throw new Error(`Base registry contains an unverified package entry: ${entry?.industryId ?? 'unknown'}`);
    }
  }
  if (!assets || assets.length !== 3 || new Set(assets.map((asset) => `${asset.operatingSystem}/${asset.architecture}`)).size !== 3) {
    throw new Error('Exactly three unique Beverage platform assets are required.');
  }
  const sortedAssets = [...assets].sort((a, b) => `${a.operatingSystem}/${a.architecture}`.localeCompare(`${b.operatingSystem}/${b.architecture}`));
  const version = BEVERAGE_VERSION;
  const minimumCoreVersion = sortedAssets[0].packageInfo?.minimumCoreVersion;
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(minimumCoreVersion ?? '') ||
      sortedAssets.some((asset) => asset.packageInfo?.minimumCoreVersion !== minimumCoreVersion || asset.packageInfo.version !== version)) {
    throw new Error('Beverage artifact versions or minimum core versions do not match.');
  }
  const manifest = {
    schemaVersion: 1,
    industryId: BEVERAGE_ID,
    industryName: BEVERAGE_NAME,
    description: 'Beverage and water manufacturing operations application.',
    packageName: BEVERAGE_PACKAGE,
    version,
    minimumCoreVersion,
    releaseDate: generatedAt,
    releaseChannel: 'preview',
    availability: 'available',
    migrationVersion: BEVERAGE_MIGRATION,
    entryPoint: 'index.html',
    backendEntryPoint: 'migrations/README.md',
    assets: sortedAssets.map((asset) => ({
      operatingSystem: asset.operatingSystem,
      architecture: asset.architecture,
      downloadUrl: `https://github.com/${repository}/releases/download/${encodeURIComponent(releaseTag ?? `industry-packages-beverage-staging-run-${runId}`)}/${encodeURIComponent(asset.archiveName)}`,
      packageSizeBytes: asset.packageSizeBytes,
      sha256: asset.sha256,
      archiveFormat: 'tar.gz',
      backendRuntime: asset.descriptor,
    })),
  };
  const signature = { algorithm: 'Ed25519', keyId, value: sign(null, Buffer.from(canonicalJson(manifest)), privateKey).toString('base64') };
  const beverage = { ...manifest, signature };
  const packages = baseRegistry.packages.filter((entry) => entry.industryId !== BEVERAGE_ID);
  packages.push(beverage);
  const registry = { ...baseRegistry, schemaVersion: 1, generatedAt, releaseTag: releaseTag ?? `beverage-staging-run-${runId}`, packages };
  if (!verify(null, Buffer.from(canonicalJson(withoutSignature(beverage))), trusted, Buffer.from(signature.value, 'base64'))) {
    throw new Error('Generated Beverage signature did not verify against the trusted public key.');
  }
  return registry;
}

export function validateRuntimeDescriptor(value, platform, architecture) {
  const allowed = (platform === 'win32' && architecture === 'x64') || (platform === 'darwin' && ['x64', 'arm64'].includes(architecture));
  const entryPoint = platform === 'win32' ? 'backend/runtime.exe' : 'backend/runtime';
  if (!allowed || value?.kind !== 'executable-v1' || value.platform !== platform || value.architecture !== architecture ||
      value.entryPoint !== entryPoint || !/^[a-f0-9]{64}$/.test(value.sha256 ?? '')) throw new Error(`Invalid Beverage backend descriptor for ${platform}/${architecture}.`);
  return value;
}

function withoutSignature(value) { const { signature, ...payload } = value; return payload; }
async function hashFile(path) {
  const hash = createHash('sha256');
  await new Promise((resolve, reject) => { const stream = createReadStream(path); stream.on('data', (chunk) => hash.update(chunk)); stream.on('error', reject); stream.on('end', resolve); });
  return hash.digest('hex');
}
