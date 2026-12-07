import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type PendingUpdateAttempt = {
  id: string;
  target: string;
};

export function createUpdateAttemptTracker(directory: string) {
  const file = join(directory, 'pending-attempt.json');
  return {
    read(): PendingUpdateAttempt | null {
      try {
        if (statSync(file).size > 512) return null;
        const attempt: Partial<PendingUpdateAttempt> | null = JSON.parse(readFileSync(file, 'utf8'));
        if (!attempt || typeof attempt.id !== 'string' || typeof attempt.target !== 'string' ||
            !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(attempt.id) ||
            !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(attempt.target)) return null;
        return { id: attempt.id, target: attempt.target };
      } catch (error) {
        if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    },
    save(attempt: PendingUpdateAttempt) {
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      writeFileSync(file + '.tmp', JSON.stringify(attempt), { encoding: 'utf8', mode: 0o600, flush: true });
      renameSync(file + '.tmp', file);
    },
    clear() { rmSync(file, { force: true }); },
  };
}
