import { appendFileSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export function safeDiagnostic(value: unknown): string {
  const raw = value instanceof Error ? value.message : typeof value === 'string' ? value : '';
  return raw.slice(0, 8192)
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[url]')
    .replace(/(?:Bearer\s+|(?:token|password|authorization|api[_-]?key|secret)\s*[:=]\s*)[^\s,;]+/gi, '[credential]')
    .replace(/[A-Za-z]:\\Users\\[^\\\s]+/gi, '[user-home]')
    .replace(/[\r\n\x00-\x1f]/g, ' ').slice(0, 1200);
}

export function createUpdateDiagnostics(directory: string, current: string, maxBytes = 1024 * 1024) {
  const file = join(directory, 'updater.jsonl');
  let attempt = randomUUID();
  let warned = false;
  function record(event: string, stage: string, target?: string, error?: unknown) {
    try {
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      const line = JSON.stringify({ timestamp: new Date().toISOString(), attempt, current,
        target, event, stage, ...(error === undefined ? {} : { detail: safeDiagnostic(error) }) }) + '\n';
      let size = 0;
      try { size = statSync(file).size; } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      }
      if (size + Buffer.byteLength(line) > maxBytes) {
        rmSync(file + '.1', { force: true });
        if (size) renameSync(file, file + '.1');
      }
      appendFileSync(file, line, { encoding: 'utf8', mode: 0o600, flush: true });
    } catch {
      if (!warned) { warned = true; console.warn('[updater] diagnostic journal unavailable'); }
    }
  }
  return { record, begin() { attempt = randomUUID(); } };
}
