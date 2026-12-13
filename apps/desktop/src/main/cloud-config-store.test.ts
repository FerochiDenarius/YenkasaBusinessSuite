import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { applySavedCloudConfig, persistCloudConfig, type StoredCloudConfig } from './cloud-config-store';

const roots: string[] = [];
async function root() {
  const path = await mkdtemp(join(tmpdir(), 'cloud-config-test-'));
  roots.push(path);
  return path;
}
afterEach(async () => { await Promise.all(roots.splice(0).map(path => rm(path, { recursive: true, force: true }))); });
const fixture = (name: string): StoredCloudConfig => ({
  projectUrl: 'https://example.supabase.co', projectRef: 'example', databaseHost: 'pooler.example.com',
  databasePort: 5432, databaseName: name, databaseUser: 'postgres.example', encryptedPassword: 'encrypted-fixture-' + name,
});
const verify = (encrypted: string) => encrypted.startsWith('encrypted-fixture-');

it('persists exact encrypted settings separately for all industries across repeated reads', async () => {
  const base = await root();
  for (const industry of ['school', 'builders', 'beverage']) {
    const path = join(base, industry, 'cloud-database-config.json');
    await persistCloudConfig(path, fixture(industry), verify);
  }
  for (const industry of ['school', 'beverage', 'builders', 'school']) {
    const path = join(base, industry, 'cloud-database-config.json');
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(fixture(industry));
    if (process.platform !== 'win32') expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await readdir(join(base, industry))).toEqual(['cloud-database-config.json']);
  }
});

it('keeps previously saved settings if password verification fails before replacement', async () => {
  const path = join(await root(), 'cloud-database-config.json');
  await persistCloudConfig(path, fixture('old'), verify);
  await expect(persistCloudConfig(path, fixture('new'), () => false)).rejects.toThrow();
  expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(fixture('old'));
});

it('keeps new credentials when backend restart fails and retries without changing saved data', async () => {
  const path = join(await root(), 'cloud-database-config.json');
  await persistCloudConfig(path, fixture('old'), verify);
  const result = await applySavedCloudConfig(() => persistCloudConfig(path, fixture('new'), verify),
    async () => { throw new Error('backend offline'); });
  expect(result.backendReady).toBe(false);
  const saved = JSON.parse(await readFile(path, 'utf8')) as StoredCloudConfig;
  expect(saved).toEqual(fixture('new'));
  expect(await applySavedCloudConfig(() => persistCloudConfig(path, saved, verify), async () => {})).toEqual({ backendReady: true });
  expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(saved);
});

it('does not activate the backend when durable save fails', async () => {
  let activated = false;
  await expect(applySavedCloudConfig(async () => { throw new Error('disk unavailable'); },
    async () => { activated = true; })).rejects.toThrow('disk unavailable');
  expect(activated).toBe(false);
});
