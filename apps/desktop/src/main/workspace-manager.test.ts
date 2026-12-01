import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { WorkspaceManager } from './workspace-manager';
const roots: string[] = [];
function root() { const path = mkdtempSync(join(tmpdir(), 'workspace-test-')); roots.push(path); return path; }
afterEach(() => roots.splice(0).forEach(path => rmSync(path, { recursive: true, force: true })));
it('preserves the adopted database and opens one persistent workspace per industry after restart', () => {
  const path = root(); const backup = join(path, 'backup.db'); writeFileSync(backup, 'preserved');
  const manager = new WorkspaceManager(path);
  const block = manager.adopt('BLOCK_FACTORY_MANUFACTURING', '.', backup);
  const school = manager.ensure('SCHOOL_MANAGEMENT'); manager.activate(school);
  expect(manager.ensure('SCHOOL_MANAGEMENT').id).toBe(school.id);
  expect(manager.path(block)).toBe(path);
  expect(manager.path(school)).not.toBe(path);
  const restarted = new WorkspaceManager(path);
  expect(restarted.active()?.id).toBe(school.id);
  expect(restarted.list()).toHaveLength(2);
  restarted.activate(block);
  expect(new WorkspaceManager(path).active()?.id).toBe(block.id);
  expect(readFileSync(backup, 'utf8')).toBe('preserved');
});
it('requires a backup and refuses duplicate legacy databases without overwriting either', () => {
  const path = root(); const manager = new WorkspaceManager(path);
  expect(() => manager.adopt('SCHOOL_MANAGEMENT', '.', '')).toThrow(/backup/);
  const backup = join(path, 'backup.db'); writeFileSync(backup, 'preserved');
  manager.adopt('SCHOOL_MANAGEMENT', '.', backup);
  expect(() => manager.adopt('SCHOOL_MANAGEMENT', 'other', backup)).toThrow(/reconciliation/);
  expect(manager.list()).toHaveLength(1);
});
it('rejects corrupt registry and directory traversal instead of resetting organization state', () => {
  const path = root(); writeFileSync(join(path, 'workspaces.json'), '{broken');
  expect(() => new WorkspaceManager(path)).toThrow();
  writeFileSync(join(path, 'workspaces.json'), JSON.stringify({schemaVersion: 1, activeId: null, workspaces:[{id:'a',industryId:'SCHOOL_MANAGEMENT',directory:'../escape'}]}));
  expect(() => new WorkspaceManager(path)).toThrow(/directory/);
});
