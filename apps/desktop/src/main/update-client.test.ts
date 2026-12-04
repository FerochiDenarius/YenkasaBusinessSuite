import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkUpdate, downloadUpdate } from './update-client';
import { canonicalJson } from './update-protocol.mjs';

const keys = vi.hoisted(() => ({ pair: undefined as ReturnType<typeof generateKeyPairSync> | undefined }));
vi.mock('node:crypto', async importOriginal => {
  const crypto = await importOriginal<typeof import('node:crypto')>();
  keys.pair = crypto.generateKeyPairSync('ed25519');
  return { ...crypto, createPublicKey: () => keys.pair!.publicKey };
});

const fixtureKeys = keys.pair!;
const bytes = 'synthetic Windows installer';
const manifest = {
  schemaVersion: 1, environment: 'staging', application: 'business-suite',
  industry: '', os: 'windows', arch: 'x64', channel: 'beta', version: '0.1.3',
  id: 'a'.repeat(32), sha256: createHash('sha256').update(bytes).digest('hex'),
  filename: 'staging-upgrade.exe', size: Buffer.byteLength(bytes), notes: 'Updater test release.',
};
function signedRelease(change: Partial<typeof manifest> = {}) {
  return {
    manifest: { ...manifest, ...change },
    signature: {
      algorithm: 'Ed25519', keyId: 'yenkasa-staging-2026-12-r2',
      value: sign(null, Buffer.from(canonicalJson({ ...manifest, ...change })), fixtureKeys.privateKey).toString('base64'),
    },
  };
}

describe('core Windows staging updater', () => {
  let directory: string;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'yenkasa-staging-updater-'));
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(directory, { recursive: true, force: true });
  });

  it('rejects manifest changes made after signing', async () => {
    const update = signedRelease();
    update.manifest.version = '0.1.4';
    fetchMock.mockResolvedValueOnce(Response.json({ update }));
    await expect(checkUpdate('0.1.2')).rejects.toThrow('signature');
  });

  it('rejects an otherwise signed production release', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ update: signedRelease({ environment: 'production' }) }));
    await expect(checkUpdate('0.1.2')).rejects.toThrow('incompatible');
  });

  it('revalidates and reuses a verified installer on retry without downloading again', async () => {
    const available = () => Response.json({ update: signedRelease() });
    fetchMock.mockResolvedValueOnce(available())
      .mockResolvedValueOnce(new Response(bytes))
      .mockResolvedValueOnce(available())
      .mockResolvedValueOnce(available());
    const first = await downloadUpdate('0.1.2', manifest, directory, vi.fn(), vi.fn());
    const retry = await downloadUpdate('0.1.2', manifest, directory, vi.fn(), vi.fn());
    expect(retry.path).toBe(first.path);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/v1/packages/'))).toHaveLength(1);
  });

  it.each(['valid', 'corrupt', 'withdrawn'])('handles a %s installer before elevation', async kind => {
    fetchMock.mockResolvedValueOnce(Response.json({ update: signedRelease() }))
      .mockResolvedValueOnce(new Response(kind === 'corrupt' ? 'X' + bytes.slice(1) : bytes))
      .mockResolvedValueOnce(Response.json({ update: kind === 'withdrawn' ? null : signedRelease() }));
    const transfer = downloadUpdate('0.1.2', manifest, directory, vi.fn(), vi.fn());
    if (kind === 'valid') {
      const result = await transfer;
      expect(await readFile(result.path, 'utf8')).toBe(bytes);
    } else {
      await expect(transfer).rejects.toThrow(kind === 'corrupt' ? 'checksum' : 'no longer available');
      expect(await readdir(directory)).toEqual([]);
    }
  });
});
