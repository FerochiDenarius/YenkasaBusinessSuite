import { createHash, createPublicKey, randomUUID, verify } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { canonicalJson, compare, sha256, version } from './update-protocol.mjs';

const base = 'https://yenkasa-update-server-staging.enkasa-ontrol-enter.workers.dev';
const keyId = 'yenkasa-staging-2026-12-r2';
const key = createPublicKey({
  key: Buffer.from('MCowBQYDK2VwAyEAN3+I57MGlCEHv5rcfTItu8cBy/DqhepyVg/+m/qfMSQ=', 'base64'),
  type: 'spki',
  format: 'der',
});

type Manifest = {
  id: string; version: string; size: number; sha256: string; notes: string;
  filename: string; schemaVersion: number; environment: string; application: string;
  industry: string; os: string; arch: string; channel: string;
};

export async function checkUpdate(current: string): Promise<Manifest | null> {
  const url = new URL('/v1/check', base);
  url.search = new URLSearchParams({ application: 'business-suite', version: current, channel: 'beta', os: 'windows', arch: 'x64' }).toString();
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Could not reach the update service.');
  const { update } = await response.json() as {
    update: { manifest: Manifest; signature: { algorithm: string; keyId: string; value: string } } | null;
  };
  if (update === null) return null;
  const { manifest: m, signature: s } = update;
  if (s?.algorithm !== 'Ed25519' || s.keyId !== keyId ||
      !verify(null, Buffer.from(canonicalJson(m)), key, Buffer.from(s.value, 'base64'))) {
    throw new Error('The release signature could not be verified.');
  }
  const installed = version(current);
  const next = version(m.version);
  if (m.schemaVersion !== 1 || m.environment !== 'staging' || m.application !== 'business-suite' ||
      m.industry !== '' || m.os !== 'windows' || m.arch !== 'x64' || !['stable', 'beta'].includes(m.channel) ||
      !installed || !next || compare(next, installed) <= 0 || !/^[a-f0-9]{32}$/.test(m.id) ||
      !sha256.test(m.sha256) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,135}\.exe$/i.test(m.filename) ||
      !Number.isSafeInteger(m.size) || m.size < 1 || m.size > 512 * 1024 * 1024 || typeof m.notes !== 'string') {
    throw new Error('The signed release is incompatible with this installation.');
  }
  return m;
}

async function installerMatches(path: string, release: Manifest): Promise<boolean> {
  const info = await lstat(path);
  if (!info.isFile() || info.size !== release.size) return false;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex') === release.sha256;
}

export async function downloadUpdate(current: string, release: Manifest, cache: string,
  progress: (percent: number) => void, verifying: () => void) {
  const active = await checkUpdate(current);
  if (!active || canonicalJson(active) !== canonicalJson(release)) throw new Error('The release changed. Check for updates again.');
  await mkdir(cache, { recursive: true });
  for (const entry of await readdir(cache, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('download-')) continue;
    const directory = join(cache, entry.name);
    const files = await readdir(directory, { withFileTypes: true }).catch(() => []);
    for (const file of files) {
      if (!file.isFile() || !/^[a-f0-9-]{36}\.exe$/i.test(file.name)) continue;
      const path = join(directory, file.name);
      if (await installerMatches(path, release).catch(() => false)) {
        verifying();
        return { path, directory };
      }
    }
  }
  const directory = await mkdtemp(join(cache, 'download-'));
  const path = join(directory, randomUUID() + '.exe');
  try {
    const signal = AbortSignal.timeout(30 * 60 * 1000);
    const response = await fetch(new URL('/v1/packages/' + release.id, base), { redirect: 'error', signal });
    if (response.status !== 200 || !response.body) throw new Error('The installer download failed.');
    let received = 0;
    let lastPercent = -1;
    const measure = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        received += chunk.length;
        if (received > release.size) return callback(new Error('Installer exceeds its signed size.'));
        const percent = Math.floor(100 * received / release.size);
        if (percent !== lastPercent) progress(lastPercent = percent);
        callback(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), measure,
      createWriteStream(path, { flags: 'wx', mode: 0o600 }), { signal });
    verifying();
    const confirmed = await checkUpdate(current);
    if (!confirmed || canonicalJson(confirmed) !== canonicalJson(release)) throw new Error('The release is no longer available.');
    if (received !== release.size || !await installerMatches(path, release)) throw new Error('Installer checksum mismatch.');
    return { path, directory };
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}
