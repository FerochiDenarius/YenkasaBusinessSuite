import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { WorkspaceManager, validateLocalDatabaseName } from './workspace-manager';

const roots: string[] = [];
function root() { const path = mkdtempSync(join(tmpdir(), 'workspace-test-')); roots.push(path); return path; }
afterEach(() => roots.splice(0).forEach(path => rmSync(path, { recursive: true, force: true })));

function create(manager: WorkspaceManager, industryId: string, name: string) {
  const draft = manager.allocate(industryId, name);
  mkdirSync(join(manager.path(draft), 'data'), { recursive: true });
  writeFileSync(manager.databasePath(draft), draft.id);
  return manager.register(draft);
}

it('preserves the adopted path and opens the named workspace on restart', () => {
  const path = root();
  const backup = join(path, 'backup.db');
  writeFileSync(backup, 'preserved');
  const manager = new WorkspaceManager(path);
  const block = manager.adopt('BLOCK_FACTORY_MANUFACTURING', '.', backup, 'original-id');
  const school = create(manager, 'SCHOOL_MANAGEMENT', 'my-school.db');
  manager.activate(school);
  expect(manager.path(block)).toBe(path);
  expect(manager.databaseName(block)).toBe('yenkasa-local.db');
  const restarted = new WorkspaceManager(path);
  expect(restarted.active()?.id).toBe(school.id);
  expect(restarted.databasePath(school)).toBe(join(restarted.path(school), 'data', 'my-school.db'));
  expect(restarted.list()).toHaveLength(2);
  restarted.activate(block);
  expect(new WorkspaceManager(path).active()?.id).toBe('original-id');
  expect(readFileSync(backup, 'utf8')).toBe('preserved');
});

it('adopts several organizations in an industry while rejecting duplicate identities', () => {
  const path = root();
  const manager = new WorkspaceManager(path);
  const backup = join(path, 'backup.db');
  expect(() => manager.adopt('SCHOOL_MANAGEMENT', '.', '')).toThrow(/backup/);
  writeFileSync(backup, 'preserved');
  manager.adopt('SCHOOL_MANAGEMENT', '.', backup, 'first');
  manager.adopt('SCHOOL_MANAGEMENT', 'another', backup, 'second');
  expect(() => manager.adopt('SCHOOL_MANAGEMENT', 'duplicate', backup, 'first')).toThrow(/already registered/);
  expect(() => manager.forIndustry('SCHOOL_MANAGEMENT')).toThrow(/specific organization/);
  expect(manager.get('second')?.directory).toBe('another');
  expect(manager.list()).toHaveLength(2);
});

it('remembers a verified named database after its registry entry is restored', () => {
  const path = root();
  const directory = 'workspaces/BEVERAGE_WATER_MANUFACTURING';
  const data = join(path, directory, 'data');
  mkdirSync(data, { recursive: true });
  writeFileSync(join(data, 'yk_beverages.db'), 'existing organization');
  const backup = join(path, 'verified-backup.db');
  writeFileSync(backup, 'existing organization');
  const manager = new WorkspaceManager(path);
  const beverage = manager.adopt('BEVERAGE_WATER_MANUFACTURING', directory, backup, 'existing-id', 'yk_beverages.db');
  manager.activate(beverage);
  const restarted = new WorkspaceManager(path);
  expect(restarted.databasePath(restarted.active()!)).toBe(join(data, 'yk_beverages.db'));
  expect(() => restarted.adopt('BEVERAGE_WATER_MANUFACTURING', directory, backup, 'existing-id', 'wrong.db'))
    .toThrow(/identity/);
});

it('rejects corrupt registry, directory traversal, unsafe filenames and missing database files', () => {
  const path = root();
  const manager = new WorkspaceManager(path);
  for (const name of ['../other.db', 'CON.db', 'new.db-wal', 'yenkasa-local.db', 'x.db/other']) {
    expect(() => validateLocalDatabaseName(name)).toThrow();
  }
  const draft = manager.allocate('SCHOOL_MANAGEMENT', 'school.db');
  expect(() => manager.register(draft)).toThrow(/not been created/);
  writeFileSync(join(path, 'workspaces.json'), '{broken');
  expect(() => new WorkspaceManager(path)).toThrow();
  writeFileSync(join(path, 'workspaces.json'), JSON.stringify({
    schemaVersion: 1, activeId: null, workspaces: [{ id: 'a', industryId: 'SCHOOL_MANAGEMENT', directory: '../escape' }],
  }));
  expect(() => new WorkspaceManager(path)).toThrow(/directory/);
});

it('preserves storage and cloud configurations for two organizations in each industry', () => {
  const path = root();
  let manager = new WorkspaceManager(path);
  const industries = ['SCHOOL_MANAGEMENT', 'BUILDERS_STOCK_MANAGEMENT', 'BLOCK_FACTORY_MANUFACTURING', 'BEVERAGE_WATER_MANUFACTURING'];
  const fixtures = [...industries, ...industries].map(industry => {
    const workspace = create(manager, industry, 'business.db');
    const config = join(manager.path(workspace), 'cloud-database-config.json');
    const contents = JSON.stringify({ databaseName: workspace.id, encryptedPassword: 'fixture' });
    writeFileSync(config, contents);
    return { workspace, config, contents };
  });
  for (const fixture of [...fixtures, fixtures[0]]) {
    manager.activate(fixture.workspace);
    manager = new WorkspaceManager(path);
    expect(manager.active()?.id).toBe(fixture.workspace.id);
    for (const original of fixtures) {
      expect(readFileSync(manager.databasePath(original.workspace), 'utf8')).toBe(original.workspace.id);
      expect(readFileSync(original.config, 'utf8')).toBe(original.contents);
    }
  }
});

it('switches a named file only after it exists, retains identity, and can restore the registry entry', () => {
  const path = root();
  const manager = new WorkspaceManager(path);
  const school = create(manager, 'SCHOOL_MANAGEMENT', 'original.db');
  manager.activate(school);
  expect(() => manager.setDatabaseName(school.id, 'renamed.db')).toThrow(/missing/);
  writeFileSync(join(manager.path(school), 'data', 'renamed.db'), school.id);
  manager.setDatabaseName(school.id, 'renamed.db');
  expect(new WorkspaceManager(path).active()?.localDatabaseName).toBe('renamed.db');
  manager.setDatabaseName(school.id, school.localDatabaseName);
  expect(new WorkspaceManager(path).active()?.id).toBe(school.id);
  expect(new WorkspaceManager(path).active()?.localDatabaseName).toBe('original.db');
});
