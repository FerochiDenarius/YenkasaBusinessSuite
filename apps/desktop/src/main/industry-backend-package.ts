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

export function isBackendDescriptor(value: unknown, platform: string, architecture: string): value is BackendDescriptor {
  if (!value || typeof value !== 'object') return false;
  const descriptor = value as Partial<BackendDescriptor>;
  return (platform === 'win32' && architecture === 'x64' || platform === 'darwin' && ['x64', 'arm64'].includes(architecture)) &&
    descriptor.kind === 'executable-v1' && descriptor.platform === platform && descriptor.architecture === architecture &&
    descriptor.entryPoint === (platform === 'win32' ? 'backend/runtime.exe' : 'backend/runtime') &&
    typeof descriptor.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(descriptor.sha256);
}

/** Descriptor must originate from authenticated release content, not a mutable installed JSON file. */
export async function resolveVerifiedBackend(
  packageRoot: string, descriptor: BackendDescriptor,
  platform: NodeJS.Platform, architecture: string,
): Promise<string> {
  if (descriptor?.platform !== platform || descriptor.architecture !== architecture) {
    throw new Error('Incompatible backend runtime');
  }
  if (!isBackendDescriptor(descriptor, platform, architecture)) throw new Error('Invalid backend descriptor');
  const root = await realpath(resolve(packageRoot));
  const directory = join(root, 'backend');
  const executable = join(root, ...descriptor.entryPoint.split('/'));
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
