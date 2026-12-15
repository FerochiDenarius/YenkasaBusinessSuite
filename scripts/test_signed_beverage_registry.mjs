import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, verify } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as tar from 'tar';
import { BEVERAGE_VERSION, buildSignedBeverageRegistry, canonicalJson, verifyBeverageArtifacts } from './beverage_staging_signing.mjs';

const root = await mkdtemp(join(tmpdir(), 'beverage-signing-test-'));
try {
  const keyPair = generateKeyPairSync('ed25519');
  const privateKeyPem = keyPair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const trustedPublicKeyPem = keyPair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const artifactDirectory = join(root, 'artifacts');
  await mkdir(artifactDirectory);
  const platformSets = [['win32', 'x64'], ['darwin', 'x64'], ['darwin', 'arm64']];
  for (const [platform, architecture] of platformSets) {
    const packageRoot = join(root, `${platform}-${architecture}`, 'drinks-manufacturing');
    await mkdir(join(packageRoot, 'backend'), { recursive: true });
    await mkdir(join(packageRoot, 'migrations'));
    await writeFile(join(packageRoot, 'index.html'), '<script type="module" src="./main.js"></script>');
    await writeFile(join(packageRoot, 'main.js'), 'export {};');
    await writeFile(join(packageRoot, 'migrations', 'README.md'), 'Service-owned migrations are embedded in the executable.');
    const entryPoint = platform === 'win32' ? 'backend/runtime.exe' : 'backend/runtime';
    const runtime = Buffer.from(`runtime:${platform}:${architecture}`);
    await writeFile(join(packageRoot, entryPoint), runtime, { mode: 0o755 });
    const descriptor = { kind: 'executable-v1', platform, architecture, entryPoint, sha256: createHash('sha256').update(runtime).digest('hex') };
    await writeFile(join(packageRoot, 'industry-package.json'), JSON.stringify({ schemaVersion: 1,
      industryId: 'BEVERAGE_WATER_MANUFACTURING', packageName: 'drinks-manufacturing', version: BEVERAGE_VERSION, minimumCoreVersion: BEVERAGE_VERSION,
      entryPoint: 'index.html', migrationVersion: '0006_cloud_delivery', backendEntryPoint: 'migrations/README.md' }));
    const archiveName = `drinks-manufacturing-${BEVERAGE_VERSION}-${platform}-${architecture}.tar.gz`;
    await tar.c({ file: join(artifactDirectory, archiveName), cwd: join(root, `${platform}-${architecture}`), gzip: true, portable: true }, ['drinks-manufacturing']);
    await writeFile(join(artifactDirectory, `drinks-manufacturing-${platform}-${architecture}.backend.json`), JSON.stringify(descriptor));
  }

  const assets = await verifyBeverageArtifacts(artifactDirectory);
  await writeFile(join(artifactDirectory, 'SHA256SUMS.txt'), 'checksums supplied with the build artifacts\n');
  assert.equal((await verifyBeverageArtifacts(artifactDirectory)).length, 3);
  assert.deepEqual(assets.map((asset) => [asset.descriptor.platform, asset.architecture]).sort(), [
    ['darwin', 'arm64'], ['darwin', 'x64'], ['win32', 'x64'],
  ]);
  const baseManifest = { schemaVersion: 1, industryId: 'SCHOOL_MANAGEMENT', version: '0.1.1' };
  const baseEntry = { ...baseManifest, signature: { algorithm: 'Ed25519', keyId: 'yenkasa-industry-2026-01', value: sign(null, Buffer.from(canonicalJson(baseManifest)), keyPair.privateKey).toString('base64') } };
  const registry = buildSignedBeverageRegistry({ baseRegistry: { schemaVersion: 1, packages: [baseEntry], releaseTag: 'existing' },
    assets, releaseTag: 'staging-48792802387', runId: '48792802387', repository: 'FerochiDenarius/YenkasaBusinessSuite',
    privateKeyPem, trustedPublicKeyPem, generatedAt: '2026-12-11T00:00:00.000Z' });
  assert.equal(registry.packages[0], baseEntry, 'existing signed package entries must be retained unchanged');
  const beverage = registry.packages.find((entry) => entry.industryId === 'BEVERAGE_WATER_MANUFACTURING');
  assert.equal(beverage.assets.length, 3);
  assert.equal(beverage.signature.keyId, 'yenkasa-industry-2026-01');
  const { signature, ...signedPayload } = beverage;
  assert.equal(verify(null, Buffer.from(canonicalJson(signedPayload)), keyPair.publicKey, Buffer.from(signature.value, 'base64')), true);
  for (const asset of beverage.assets) {
    assert.match(asset.sha256, /^[a-f0-9]{64}$/);
    assert.equal(asset.backendRuntime.platform, asset.operatingSystem === 'windows' ? 'win32' : 'darwin');
    assert.equal(asset.backendRuntime.architecture, asset.architecture);
    assert.match(asset.backendRuntime.sha256, /^[a-f0-9]{64}$/);
  }
  const wrongPair = generateKeyPairSync('ed25519');
  assert.throws(() => buildSignedBeverageRegistry({ baseRegistry: { schemaVersion: 1, packages: [baseEntry] }, assets,
    runId: '1', repository: 'FerochiDenarius/YenkasaBusinessSuite',
    privateKeyPem: wrongPair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), trustedPublicKeyPem }), /does not match embedded trust key/);

  const badDescriptor = join(artifactDirectory, 'drinks-manufacturing-darwin-arm64.backend.json');
  const descriptor = JSON.parse(await readFile(badDescriptor, 'utf8'));
  descriptor.sha256 = '0'.repeat(64);
  await writeFile(badDescriptor, JSON.stringify(descriptor));
  await assert.rejects(verifyBeverageArtifacts(artifactDirectory), /runtime checksum mismatch/);
  console.log('Beverage staging signing tests passed: manifest, Ed25519 signature, preserved entries, platform assets and runtime checksums.');
} finally { await rm(root, { recursive: true, force: true }); }
