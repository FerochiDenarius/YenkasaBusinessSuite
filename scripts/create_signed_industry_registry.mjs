import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

const releaseDirectory = resolve(process.argv[2] ?? 'apps/desktop/release/industry');
const tag = process.argv[3];
const privatePem = process.env.INDUSTRY_SIGNING_PRIVATE_KEY ?? (process.env.INDUSTRY_SIGNING_PRIVATE_KEY_FILE ? await readFile(process.env.INDUSTRY_SIGNING_PRIVATE_KEY_FILE, 'utf8') : undefined);
const keyId = process.env.INDUSTRY_SIGNING_KEY_ID ?? 'yenkasa-industry-2026-01';
if (!tag || !privatePem) throw new Error('Usage: INDUSTRY_SIGNING_PRIVATE_KEY="..." node scripts/create_signed_industry_registry.mjs <release-directory> <release-tag>');
const trustedPem = `-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAnj1cc6tc89f0hRj8HV7gw5Yj24dezgBzWCmjknDUclE=\n-----END PUBLIC KEY-----\n`;
if (keyId !== 'yenkasa-industry-2026-01') throw new Error(`Trusted public key ID is not embedded in the core: ${keyId}`);
const privateKey = createPrivateKey(privatePem);
const publicFromPrivate = createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }).toString().trim();
if (publicFromPrivate !== createPublicKey(trustedPem).export({ type: 'spki', format: 'pem' }).toString().trim()) throw new Error(`Signing private key does not match embedded trust key ${keyId}.`);

const corePackage = JSON.parse(await readFile(new URL('../apps/desktop/package.json', import.meta.url), 'utf8'));
const definitions = [
  { industryId: 'SCHOOL_MANAGEMENT', industryName: 'School Management', description: 'Manage school setup, students, fees, attendance and academic workflows.', packageName: 'school-management', migrationVersion: '0008_school_management_setup' },
  { industryId: 'BLOCK_FACTORY_MANUFACTURING', industryName: 'Block Factory Manufacturing', description: 'Manage block production, raw materials, inventory and sales.', packageName: 'block-factory', migrationVersion: '0007_manufacturing_engine' },
];
const packages = [];
for (const definition of definitions) {
  const artifact = `${definition.packageName}-${corePackage.version}-all-all.tar.gz`;
  const path = join(releaseDirectory, artifact);
  const fileInfo = await stat(path);
  if (!fileInfo.isFile() || fileInfo.size <= 0) throw new Error(`Built package archive is missing or empty: ${path}`);
  const hash = createHash('sha256');
  await new Promise((resolveHash, rejectHash) => { const stream = createReadStream(path); stream.on('data', (chunk) => hash.update(chunk)); stream.on('error', rejectHash); stream.on('end', resolveHash); });
  const sha256 = hash.digest('hex');
  const manifest = {
    schemaVersion: 1,
    industryId: definition.industryId,
    industryName: definition.industryName,
    description: definition.description,
    packageName: definition.packageName,
    version: corePackage.version,
    minimumCoreVersion: corePackage.version,
    releaseDate: new Date().toISOString(),
    releaseChannel: 'preview',
    availability: 'available',
    migrationVersion: definition.migrationVersion,
    entryPoint: 'index.html',
    backendEntryPoint: 'migrations/README.md',
    assets: [{ operatingSystem: 'all', architecture: 'all', downloadUrl: `https://github.com/FerochiDenarius/YenkasaBusinessSuite/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(artifact)}`, packageSizeBytes: fileInfo.size, sha256, archiveFormat: 'tar.gz' }],
  };
  const signature = sign(null, Buffer.from(canonicalJson(manifest)), privateKey).toString('base64');
  const signed = { ...manifest, signature: { algorithm: 'Ed25519', keyId, value: signature } };
  packages.push(signed);
}
const registry = { schemaVersion: 1, generatedAt: new Date().toISOString(), releaseTag: tag, packages };
await writeFile(join(releaseDirectory, 'industry-registry.json'), `${JSON.stringify(registry, null, 2)}\n`, { mode: 0o644 });
console.log(JSON.stringify({ registry: join(releaseDirectory, 'industry-registry.json'), packageArtifacts: packages.flatMap((item) => item.assets.map((asset) => ({ name: basename(new URL(asset.downloadUrl).pathname), size: asset.packageSizeBytes, sha256: asset.sha256 }))) }, null, 2));

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
  return JSON.stringify(value);
}
