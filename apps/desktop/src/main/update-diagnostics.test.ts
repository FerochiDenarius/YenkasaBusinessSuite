import { describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createUpdateDiagnostics, safeDiagnostic } from './update-diagnostics';

describe('update diagnostics', () => {
  it('persists structured records with correlated attempt and failure stage', () => {
    const dir = mkdtempSync(join(tmpdir(), 'yk-updates-'));
    try {
      const log = createUpdateDiagnostics(dir, '0.1.10');
      log.record('start', 'download', '0.1.11');
      log.record('failed', 'download', '0.1.11', new Error('HTTP 416'));
      log.begin();
      log.record('start', 'check');
      const rows = readFileSync(join(dir, 'updater.jsonl'), 'utf8').trim().split('\n').map(s => JSON.parse(s));
      expect(rows[0].attempt).toBe(rows[1].attempt);
      expect(rows[2].attempt).not.toBe(rows[1].attempt);
      expect(rows[1]).toMatchObject({ current: '0.1.10', target: '0.1.11', stage: 'download', detail: 'HTTP 416' });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('redacts common credentials and bounds diagnostic strings', () => {
    const result = safeDiagnostic('Bearer abc123 password=secret123 https://example.com/?token=private\n' + 'x'.repeat(5000));
    for (const secret of ['abc123', 'secret123', 'private', '\n']) expect(result).not.toContain(secret);
    expect(result.length).toBeLessThanOrEqual(1200);
  });
  it('rotates bounded logs', () => {
    const dir = mkdtempSync(join(tmpdir(), 'yk-updates-'));
    try {
      const log = createUpdateDiagnostics(dir, '0.1.10', 2048);
      for (let i = 0; i < 30; i++) log.record('failure', 'download', undefined, 'x'.repeat(400));
      for (const name of ['updater.jsonl', 'updater.jsonl.1']) expect(statSync(join(dir, name)).size).toBeLessThanOrEqual(2048);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('does not throw when the diagnostic directory is unavailable', () => {
    const dir = mkdtempSync(join(tmpdir(), 'yk-updates-'));
    try {
      const blocked = join(dir, 'blocked');
      writeFileSync(blocked, 'not a directory');
      expect(() => createUpdateDiagnostics(blocked, '0.1.10').record('failure', 'download')).not.toThrow();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
