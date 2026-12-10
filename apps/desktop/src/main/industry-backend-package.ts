import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export interface BackendDescriptor {
  kind: 'executable-v1';
  platform: 'win32' | 'darwin';
  architecture: 'x64' | 'arm64';
  entryPoint: string;
  sha256: string;
}

/** Descriptor must originate from authenticated release content, not a mutable installed JSON file. */
export async function resolveVerifiedBackend(
  packageRoot: string, descriptor: BackendDescriptor,
  platform: NodeJS.Platform, architecture: string,
): Promise<string> {
  if (!descriptor || descriptor.kind !== 'executable-v1' ||
      !['win32', 'darwin'].includes(platform) || !['x64', 'arm64'].includes(architecture) ||
      descriptor.platform !== platform || descriptor.architecture !== architecture) {
    throw new Error('Incompatible backend runtime');
  }
  const expected = platform === 'win32' ? 'backend/runtime.exe' : 'backend/runtime';
  if (descriptor.entryPoint !== expected || typeof descriptor.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/i.test(descriptor.sha256)) throw new Error('Invalid backend descriptor');
  const root = await realpath(resolve(packageRoot));
  const directory = join(root, 'backend');
  const executable = join(root, ...expected.split('/'));
  const dirInfo = await lstat(directory);
  const fileInfo = await lstat(executable);
  if (!dirInfo.isDirectory() || dirInfo.isSymbolicLink() ||
      !fileInfo.isFile() || fileInfo.isSymbolicLink() || fileInfo.nlink !== 1 ||
      await realpath(executable) !== executable) throw new Error('Unsafe backend executable path');
  if (platform === 'darwin' && !(fileInfo.mode & 0o100)) throw new Error('Backend is not executable');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(executable)) hash.update(chunk);
  if (hash.digest('hex') !== descriptor.sha256.toLowerCase()) throw new Error('Backend checksum mismatch');
  return executable;
}
