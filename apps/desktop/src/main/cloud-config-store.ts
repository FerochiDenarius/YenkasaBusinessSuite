import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';

export type StoredCloudConfig = {
  projectUrl: string;
  projectRef: string;
  databaseHost: string;
  databasePort: number;
  databaseName: string;
  databaseUser: string;
  encryptedPassword: string;
};

/** A connection file is independent of the backend process and its readiness.
 * Verify the exact encrypted bytes before replacing an existing configuration.
 */
export async function persistCloudConfig(path: string, config: StoredCloudConfig,
  verifyPassword: (encrypted: string) => boolean): Promise<void> {
  if (!config.encryptedPassword || !verifyPassword(config.encryptedPassword)) {
    throw new Error('The saved database password could not be verified in the operating-system credential store.');
  }
  const directory = dirname(path);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = `${path}.${randomUUID()}.tmp`;
  const serialized = JSON.stringify(config, null, 2) + '\n';
  try {
    const file = await open(temporary, 'wx', 0o600);
    try {
      await file.writeFile(serialized, 'utf8');
      await file.sync();
    } finally { await file.close(); }
    const checked = await readFile(temporary, 'utf8');
    if (checked !== serialized || !verifyPassword(JSON.parse(checked).encryptedPassword)) {
      throw new Error('Database configuration failed read-back verification.');
    }
    await rename(temporary, path);
    // Flush the directory entry where supported. Windows does not support
    // opening directory handles this way.
    if (process.platform !== 'win32') {
      const parent = await open(directory, 'r');
      try { await parent.sync(); } finally { await parent.close(); }
    }
    if (await readFile(path, 'utf8') !== serialized) {
      throw new Error('The saved database configuration could not be verified.');
    }
  } finally {
    await unlink(temporary).catch(error => {
      if (error?.code !== 'ENOENT') throw error;
    });
  }
}

/** Saving and backend activation have different success criteria. A failed
 * activation leaves the persisted settings in place for the next attempt. */
export async function applySavedCloudConfig(save: () => Promise<void>,
  activate?: () => Promise<void>): Promise<{ backendReady: boolean }> {
  await save();
  try {
    await activate?.();
    return { backendReady: true };
  } catch {
    return { backendReady: false };
  }
}
