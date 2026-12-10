import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm, realpath, link } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveVerifiedBackend, type BackendDescriptor } from './industry-backend-package';

let root: string;
const bytes = 'test executable';
const descriptor: BackendDescriptor = { kind: 'executable-v1', platform: 'win32', architecture: 'x64', entryPoint: 'backend/runtime.exe', sha256: createHash('sha256').update(bytes).digest('hex') };
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'industry-backend-'));
  await mkdir(join(root, 'backend'));
  await writeFile(join(root, 'backend/runtime.exe'), bytes);
});
afterEach(async () => { await rm(root, { recursive: true, force: true }); });
describe('executable industry package', () => {
  it('resolves an intact executable', async () => {
    expect(await resolveVerifiedBackend(root, descriptor, 'win32', 'x64')).toBe(join(await realpath(root), 'backend/runtime.exe'));
  });
  it('rejects incompatible platform and architecture', async () => {
    await expect(resolveVerifiedBackend(root, descriptor, 'darwin', 'x64')).rejects.toThrow('Incompatible');
    await expect(resolveVerifiedBackend(root, descriptor, 'win32', 'arm64')).rejects.toThrow('Incompatible');
  });
  it('rejects traversal and absolute paths', async () => {
    for (const entryPoint of ['../runtime.exe', '/runtime.exe', 'backend/../runtime.exe']) {
      await expect(resolveVerifiedBackend(root, { ...descriptor, entryPoint }, 'win32', 'x64')).rejects.toThrow('Invalid');
    }
  });
  it('rejects modified executable content', async () => {
    await writeFile(join(root, 'backend/runtime.exe'), 'modified');
    await expect(resolveVerifiedBackend(root, descriptor, 'win32', 'x64')).rejects.toThrow('checksum');
  });
  it('rejects hard linked executables', async () => {
    await link(join(root, 'backend/runtime.exe'), join(root, 'other.exe'));
    await expect(resolveVerifiedBackend(root, descriptor, 'win32', 'x64')).rejects.toThrow('Unsafe');
  });
});
