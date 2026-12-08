import { createHash, createPublicKey, verify } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, open, rm, rename } from 'node:fs/promises';
import { join } from 'node:path';
import type { UpdateInfo } from 'electron-updater';
import { canonicalJson, compare, sha256, version } from './update-protocol.mjs';

export const UPDATE_FEED_URL =
  'https://yenkasa-update-server-staging.enkasa-ontrol-enter.workers.dev/v1/electron-updater/windows/x64/';
const apiBase = 'https://yenkasa-update-server-staging.enkasa-ontrol-enter.workers.dev';
const keyId = 'yenkasa-staging-2026-12-r2';
const sha512Base64 = /^[A-Za-z0-9+/]{86}==$/;
const key = createPublicKey({
  key: Buffer.from('MCowBQYDK2VwAyEAN3+I57MGlCEHv5rcfTItu8cBy/DqhepyVg/+m/qfMSQ=', 'base64'),
  type: 'spki',
  format: 'der',
});

function invalidMetadata(): Error {
  return Object.assign(new Error('The update service returned invalid metadata.'), { code: 'INVALID_METADATA' });
}
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type Manifest = {
  id: string; version: string; size: number; sha256: string; notes: string;
  sha512: string; filename: string; schemaVersion: number; environment: string; application: string;
  industry: string; os: string; arch: string; channel: string;
};

export async function checkUpdate(current: string, target: { os: 'windows' | 'macos'; arch: 'x64' | 'arm64' } = { os: 'windows', arch: 'x64' }): Promise<Manifest | null> {
  const url = new URL('/v1/check', apiBase);
  url.search = new URLSearchParams({ application: 'business-suite', version: current, channel: 'beta', os: target.os, arch: target.arch }).toString();
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Could not reach the update service.');
  let raw: unknown;
  try { raw = await response.json(); } catch { throw invalidMetadata(); }
  if (!isObject(raw) || !('update' in raw)) throw invalidMetadata();
  if (raw.update !== null && (!isObject(raw.update) || !isObject(raw.update.manifest) || !isObject(raw.update.signature))) throw invalidMetadata();
  const body = raw as {
    update: { manifest: Manifest; signature: { algorithm: string; keyId: string; value: string } } | null;
  };
  const { update } = body;
  if (update === null) return null;
  const { manifest: m, signature: s } = update;
  if (!m || s?.algorithm !== 'Ed25519' || s.keyId !== keyId || typeof s.value !== 'string' ||
      !verify(null, Buffer.from(canonicalJson(m)), key, Buffer.from(s.value, 'base64'))) {
    throw new Error('The release signature could not be verified.');
  }
  const installed = version(current);
  const next = version(m.version);
  if (m.schemaVersion !== 1 || m.environment !== 'staging' || m.application !== 'business-suite' ||
      m.industry !== '' || m.os !== target.os || m.arch !== target.arch || m.channel !== 'beta' ||
      !installed || !next || compare(next, installed) <= 0 || !/^[a-f0-9]{32}$/.test(m.id) ||
      typeof m.sha256 !== 'string' || !sha256.test(m.sha256) ||
      (target.os === 'windows' && (!sha512Base64.test(m.sha512) ||
      Buffer.from(m.sha512, 'base64').toString('base64') !== m.sha512)) ||
      typeof m.filename !== 'string' || !(target.os === 'macos' ? /^[A-Za-z0-9][A-Za-z0-9._-]{0,135}\.pkg$/ : /^[A-Za-z0-9][A-Za-z0-9._-]{0,135}\.exe$/i).test(m.filename) ||
      !Number.isSafeInteger(m.size) || m.size < 1 || m.size > 512 * 1024 * 1024 ||
      typeof m.notes !== 'string' || m.notes.length > 20000) {
    throw new Error('The signed release is incompatible with this installation.');
  }
  return m;
}

export function assertFeedMatches(release: Manifest, info: UpdateInfo): void {
  if (!isObject(info) || typeof info.version !== 'string' || !Array.isArray(info.files) ||
      !info.files.every(file => isObject(file) && typeof file.url === 'string' &&
        typeof file.sha512 === 'string' && (file.size === undefined || typeof file.size === 'number'))) throw invalidMetadata();
  if (info.version !== release.version) {
    throw new Error('The authenticated release does not match the Electron Updater feed version.');
  }
  const installer = info.files.find(file => /\.exe$/i.test(String(file.url)));
  if (!installer || installer.sha512 !== release.sha512 || installer.size !== release.size) {
    throw new Error('The Electron Updater feed does not match the authenticated release hashes and size.');
  }
  let url: URL;
  try {
    url = new URL(String(installer.url), UPDATE_FEED_URL);
  } catch {
    throw new Error('The Electron Updater feed contains an invalid installer URL.');
  }
  const feed = new URL(UPDATE_FEED_URL);
  let fileName: string;
  try { fileName = decodeURIComponent(url.pathname.slice(url.pathname.lastIndexOf('/') + 1)); } catch { throw invalidMetadata(); }
  if (url.protocol !== 'https:' || url.origin !== feed.origin ||
      url.username || url.password || url.search || url.hash ||
      !url.pathname.startsWith(feed.pathname) || fileName !== release.filename) {
    throw new Error('The Electron Updater feed points outside the authenticated Yenkasa release.');
  }
}

export async function verifyDownloadedInstaller(path: string, release: Manifest): Promise<void> {
  const info = await lstat(path);
  if (!info.isFile() || info.size !== release.size) {
    throw new Error('The downloaded installer size does not match the authenticated release.');
  }
  const sha256Hash = createHash('sha256');
  const sha512Hash = createHash('sha512');
  for await (const chunk of createReadStream(path)) {
    sha256Hash.update(chunk);
    sha512Hash.update(chunk);
  }
  if (sha256Hash.digest('hex') !== release.sha256 ||
      (release.os === 'windows' && sha512Hash.digest('base64') !== release.sha512)) {
    throw new Error('The downloaded installer does not match the authenticated release hashes.');
  }
}

/** Download only an authenticated macOS package into a fresh private directory. */
export async function downloadMacPackage(current: string, release: Manifest, cache: string,
  progress: (percent: number) => void): Promise<string> {
  if (release.os !== 'macos' || (release.arch !== 'x64' && release.arch !== 'arm64') ||
      !/^[a-f0-9]{32}$/.test(release.id) ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,135}\.pkg$/.test(release.filename)) throw invalidMetadata();
  const target: { os: 'macos'; arch: 'x64' | 'arm64' } = { os: 'macos', arch: release.arch };
  const fresh = await checkUpdate(current, target);
  if (!fresh || canonicalJson(fresh) !== canonicalJson(release)) throw new Error('The authenticated release changed before download.');
  await mkdir(cache, { recursive: true, mode: 0o700 });
  const directory = await mkdtemp(join(cache, 'pkg-'));
  const partial = join(directory, 'download.partial');
  const destination = join(directory, release.filename);
  try {
    const response = await fetch(new URL('/v1/packages/' + release.id, apiBase), {
      redirect: 'error', signal: AbortSignal.timeout(15 * 60 * 1000),
    });
    if (!response.ok || !response.body) throw new Error('Could not download the authenticated package.');
    const reader = response.body.getReader();
    const file = await open(partial, 'wx', 0o600);
    let received = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > release.size) throw new Error('The package exceeds its authenticated size.');
        let offset = 0;
        while (offset < value.byteLength) {
          const { bytesWritten } = await file.write(value, offset, value.byteLength - offset);
          if (!bytesWritten) throw new Error('Could not write the package.');
          offset += bytesWritten;
        }
        progress(Math.min(99, received / release.size * 100));
      }
      await file.sync();
    } finally {
      try { await reader.cancel(); } finally { await file.close(); }
    }
    await verifyDownloadedInstaller(partial, release);
    const confirmed = await checkUpdate(current, target);
    if (!confirmed || canonicalJson(confirmed) !== canonicalJson(release)) throw new Error('The authenticated release changed during download.');
    await rename(partial, destination);
    progress(100);
    return destination;
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}
