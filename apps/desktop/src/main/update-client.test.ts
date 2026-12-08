import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UPDATE_FEED_URL, assertFeedMatches, checkUpdate, verifyDownloadedInstaller } from './update-client';
import { canonicalJson } from './update-protocol.mjs';

const keys = vi.hoisted(() => ({ pair: undefined as ReturnType<typeof generateKeyPairSync> | undefined }));
vi.mock('node:crypto', async importOriginal => {
  const crypto = await importOriginal<typeof import('node:crypto')>();
  keys.pair = crypto.generateKeyPairSync('ed25519');
  return { ...crypto, createPublicKey: () => keys.pair!.publicKey };
});

const fixtureKeys = keys.pair!;
const bytes = 'synthetic Windows installer';
const sha512 = createHash('sha512').update(bytes).digest('base64');
const manifest = {
  schemaVersion: 1, environment: 'staging', application: 'business-suite',
  industry: '', os: 'windows', arch: 'x64', channel: 'beta', version: '0.1.3',
  id: 'a'.repeat(32), sha256: createHash('sha256').update(bytes).digest('hex'),
  sha512, filename: 'YenkasaBusinessSuite-0.1.3-x64.exe',
  size: Buffer.byteLength(bytes), notes: 'Updater test release.',
};
const feedInfo = {
  version: manifest.version,
  files: [{ url: manifest.filename, sha512, size: manifest.size }],
} as import('electron-updater').UpdateInfo;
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

  it('requires a valid SHA-512 hash in the authenticated release', async () => {
    const update = signedRelease({ sha512: 'not-a-hash' });
    fetchMock.mockResolvedValueOnce(Response.json({ update }));
    await expect(checkUpdate('0.1.2')).rejects.toThrow('incompatible');
  });

  it('rejects feed metadata that disagrees with the signed release', () => {
    expect(() => assertFeedMatches(manifest, feedInfo)).not.toThrow();
    expect(() => assertFeedMatches(manifest, { ...feedInfo, version: '0.1.4' })).toThrow('version');
    expect(() => assertFeedMatches(manifest, {
      ...feedInfo, files: [{ ...feedInfo.files[0], sha512: 'wrong' }],
    })).toThrow('hashes and size');
    expect(() => assertFeedMatches(manifest, {
      ...feedInfo, files: [{ ...feedInfo.files[0], url: 'https://attacker.example/update.exe' }],
    })).toThrow();
    expect(() => assertFeedMatches(manifest, {
      ...feedInfo, files: [{ ...feedInfo.files[0], url: `${manifest.filename}?redirect=1` }],
    })).toThrow();
  });

  it('verifies the downloaded file against both authenticated digests before install', async () => {
    const path = join(directory, 'release.exe');
    await writeFile(path, bytes);
    await expect(verifyDownloadedInstaller(path, manifest)).resolves.toBeUndefined();
    await writeFile(path, 'X' + bytes.slice(1));
    await expect(verifyDownloadedInstaller(path, manifest)).rejects.toThrow('authenticated release hashes');
  });

  it.each(['{', 'null', '{}', '{"update":[]}', '{"update":{"manifest":{}}}'])(
    'classifies malformed manifest responses (%s) as invalid metadata', async body => {
      fetchMock.mockResolvedValueOnce(new Response(body));
      await expect(checkUpdate('0.1.2')).rejects.toMatchObject({ code: 'INVALID_METADATA' });
    },
  );

  it('accepts a null update and an authentic signed release', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ update: null }));
    await expect(checkUpdate('0.1.2')).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(Response.json({ update: signedRelease() }));
    await expect(checkUpdate('0.1.2')).resolves.toEqual(manifest);
  });

  it('rejects malformed feed structures while accepting a fully qualified installer URL', () => {
    for (const files of [null, [null], [{ url: 42 }], [{ ...feedInfo.files[0], size: '17' }]]) {
      expect(() => assertFeedMatches(manifest, { ...feedInfo, files } as unknown as typeof feedInfo))
        .toThrow(expect.objectContaining({ code: 'INVALID_METADATA' }));
    }
    expect(() => assertFeedMatches(manifest, {
      ...feedInfo, files: [{ ...feedInfo.files[0], url: new URL(manifest.filename, UPDATE_FEED_URL).href }],
    })).not.toThrow();
  });
});

describe('macOS signed release discovery', () => {
  const fetchMock = vi.fn();
  const target = { os: 'macos', arch: 'x64' } as const;
  const mac = { os: 'macos', arch: 'x64', filename: 'YenkasaBusinessSuite-0.1.3-x64.pkg', sha512: undefined };
  function release(change: Partial<typeof manifest> = {}) {
    const { sha512: _unused, ...base } = { ...manifest, ...mac, ...change };
    return { manifest: base, signature: {
      algorithm: 'Ed25519', keyId: 'yenkasa-staging-2026-12-r2',
      value: sign(null, Buffer.from(canonicalJson(base)), fixtureKeys.privateKey).toString('base64'),
    } };
  }
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); });
  afterEach(() => vi.unstubAllGlobals());

  it.each(['x64', 'arm64'] as const)('accepts a signed %s PKG without SHA-512', async arch => {
    const update = release({ arch, filename: 'YenkasaBusinessSuite-0.1.3-' + arch + '.pkg' });
    fetchMock.mockResolvedValueOnce(Response.json({ update }));
    await expect(checkUpdate('0.1.2', { os: 'macos', arch })).resolves.toEqual(update.manifest);
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.searchParams.get('os')).toBe('macos');
    expect(url.searchParams.get('arch')).toBe(arch);
  });

  it.each([
    { arch: 'arm64' }, { os: 'windows' }, { filename: 'release.exe' },
    { filename: 'release.dmg' }, { filename: '../release.pkg' },
    { sha256: 'invalid' }, { version: '0.1.2' }, { channel: 'stable' },
    { size: 0 },
  ])('rejects incompatible signed macOS metadata %j', async change => {
    fetchMock.mockResolvedValueOnce(Response.json({ update: release(change) }));
    await expect(checkUpdate('0.1.2', target)).rejects.toThrow('incompatible');
  });

  it('rejects a tampered macOS release', async () => {
    const update = release();
    update.manifest.notes = 'tampered';
    fetchMock.mockResolvedValueOnce(Response.json({ update }));
    await expect(checkUpdate('0.1.2', target)).rejects.toThrow('signature');
  });
});
