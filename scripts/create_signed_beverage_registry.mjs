import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createPublicKey } from 'node:crypto';
import { BEVERAGE_VERSION, buildSignedBeverageRegistry, verifyBeverageArtifacts } from './beverage_staging_signing.mjs';

const directory = resolve(process.argv[2] ?? 'release-assets');
const runId = process.argv[3];
const releaseTag = process.argv[4] ?? `industry-packages-beverage-staging-run-${runId}`;
const repository = process.env.GITHUB_REPOSITORY ?? 'FerochiDenarius/YenkasaBusinessSuite';
const privatePem = process.env.INDUSTRY_SIGNING_PRIVATE_KEY;
const keyId = process.env.INDUSTRY_SIGNING_KEY_ID ?? 'yenkasa-industry-2026-01';
const baseRegistryFile = process.env.INDUSTRY_BASE_REGISTRY_PATH ?? join(directory, 'industry-registry.base.json');
const trustedPublicKeyPem = `-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAnj1cc6tc89f0hRj8HV7gw5Yj24dezgBzWCmjknDUclE=\n-----END PUBLIC KEY-----\n`;

if (!runId || !/^\d+$/.test(runId) || !privatePem) throw new Error('Usage: INDUSTRY_SIGNING_PRIVATE_KEY=… node scripts/create_signed_beverage_registry.mjs <artifact-directory> <successful-validation-run-id> [staging-tag]');
if (keyId !== 'yenkasa-industry-2026-01') throw new Error('Signing key ID does not match the embedded trusted public key.');
// Parse the configured private key without ever printing it. The helper also
// checks that its public half is exactly the embedded trust key.
createPublicKey(privatePem);
const [baseRegistry, verifiedAssets] = await Promise.all([
  readFile(baseRegistryFile, 'utf8').then(JSON.parse),
  verifyBeverageArtifacts(directory),
]);
const registry = buildSignedBeverageRegistry({ baseRegistry, assets: verifiedAssets, releaseTag, runId, repository,
  privateKeyPem: privatePem, trustedPublicKeyPem, keyId });
const output = join(directory, 'industry-registry.staging.json');
await writeFile(output, `${JSON.stringify(registry, null, 2)}\n`, { mode: 0o644 });
console.log(JSON.stringify({ registry: output, industryId: 'BEVERAGE_WATER_MANUFACTURING', version: BEVERAGE_VERSION,
  assets: registry.packages.find((entry) => entry.industryId === 'BEVERAGE_WATER_MANUFACTURING').assets.map(({ operatingSystem, architecture, packageSizeBytes, sha256 }) => ({ operatingSystem, architecture, packageSizeBytes, sha256 })) }, null, 2));
