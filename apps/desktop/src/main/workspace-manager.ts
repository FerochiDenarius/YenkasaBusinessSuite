import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve, relative, isAbsolute, sep } from 'node:path';

export const legacyDatabaseName = 'yenkasa-local.db';
export type Workspace = {
  id: string; industryId: string; directory: string; createdAt: string;
  localDatabaseName?: string; backupPath?: string;
};
type Registry = { schemaVersion: 1; activeId: string | null; workspaces: Workspace[] };

export function validateLocalDatabaseName(input: string): string {
  const name = typeof input === 'string' ? input.trim() : '';
  if (!/^[a-z0-9][a-z0-9_-]{0,62}\.(db|sqlite|sqlite3)$/i.test(name) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name) || name.toLowerCase() === legacyDatabaseName) {
    throw new Error('Choose a local filename such as my_business.db. Use letters, numbers, hyphens or underscores.');
  }
  return name;
}

function contained(root: string, path: string): boolean {
  const rel = relative(root, path);
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`);
}

export class WorkspaceManager {
  private registry: Registry;
  private readonly file: string;
  constructor(readonly root: string) {
    mkdirSync(root, { recursive: true });
    this.file = join(root, 'workspaces.json');
    this.registry = existsSync(this.file) ? JSON.parse(readFileSync(this.file, 'utf8')) : { schemaVersion: 1, activeId: null, workspaces: [] };
    if (this.registry.schemaVersion !== 1 || !Array.isArray(this.registry.workspaces)) throw new Error('Unsupported workspace registry.');
    const ids = new Set<string>();
    const directories = new Set<string>();
    for (const workspace of this.registry.workspaces) {
      const directory = this.path(workspace).toLowerCase();
      if (!/^[a-z0-9-]{1,128}$/i.test(workspace.id) || ids.has(workspace.id.toLowerCase()) || directories.has(directory)) {
        throw new Error('Duplicate or invalid workspace registry entries require recovery.');
      }
      this.databaseName(workspace);
      ids.add(workspace.id.toLowerCase());
      directories.add(directory);
    }
    if (this.registry.activeId && !this.get(this.registry.activeId)) throw new Error('Active workspace is missing.');
  }
  list(): Workspace[] { return structuredClone(this.registry.workspaces); }
  get(id: string): Workspace | undefined { return this.list().find(item => item.id === id); }
  active(): Workspace | undefined { return this.registry.activeId ? this.get(this.registry.activeId) : undefined; }
  forIndustry(industryId: string): Workspace | undefined {
    const active = this.active();
    if (active?.industryId === industryId) return active;
    const matches = this.list().filter(item => item.industryId === industryId);
    if (matches.length > 1) throw new Error('Choose a specific organization from Available Databases.');
    return matches[0];
  }
  path(workspace: Workspace): string {
    const path = resolve(this.root, workspace.directory);
    if (!contained(this.root, path)) throw new Error('Invalid workspace directory.');
    if (existsSync(path) && !contained(realpathSync(this.root), realpathSync(path))) throw new Error('Invalid workspace directory.');
    return path;
  }
  databaseName(workspace: Workspace): string {
    return workspace.localDatabaseName === undefined ? legacyDatabaseName : validateLocalDatabaseName(workspace.localDatabaseName);
  }
  databasePath(workspace: Workspace): string {
    const root = this.path(workspace);
    const path = join(root, 'data', this.databaseName(workspace));
    if (existsSync(join(root, 'data')) && !contained(realpathSync(root), realpathSync(join(root, 'data')))) {
      throw new Error('Invalid workspace database location.');
    }
    if (existsSync(path) && !lstatSync(path).isFile()) throw new Error('Invalid workspace database file.');
    return path;
  }
  adopt(industryId: string, directory: string, backupPath: string, id = randomUUID() as string, localDatabaseName?: string): Workspace {
    const existing = this.list().find(item => this.path(item) === resolve(this.root, directory));
    if (existing) {
      if (existing.industryId !== industryId || (localDatabaseName && this.databaseName(existing) !== localDatabaseName)) {
        throw new Error('Workspace database identity does not match its registry.');
      }
      return existing;
    }
    if (!backupPath || !existsSync(backupPath)) throw new Error('A verified backup is required before adopting an existing workspace.');
    return this.register({ id, industryId, directory, createdAt: new Date().toISOString(), backupPath,
      localDatabaseName: localDatabaseName ? validateLocalDatabaseName(localDatabaseName) : undefined });
  }
  allocate(industryId: string, localDatabaseName: string): Workspace {
    if (!/^[A-Z][A-Z0-9_]{1,80}$/.test(industryId)) throw new Error('Invalid industry identifier.');
    const id = randomUUID();
    return { id, industryId, directory: `workspaces/${id}`, createdAt: new Date().toISOString(),
      localDatabaseName: validateLocalDatabaseName(localDatabaseName) };
  }
  register(workspace: Workspace): Workspace {
    const directory = this.path(workspace);
    if (!/^[a-z0-9-]{1,128}$/i.test(workspace.id) || this.list().some(item =>
      item.id.toLowerCase() === workspace.id.toLowerCase() || this.path(item).toLowerCase() === directory.toLowerCase())) {
      throw new Error('This workspace identity or directory is already registered.');
    }
    if (workspace.localDatabaseName && !existsSync(this.databasePath(workspace))) throw new Error('The workspace database has not been created.');
    this.save({ ...this.registry, workspaces: [...this.registry.workspaces, workspace] });
    return workspace;
  }
  setDatabaseName(id: string, name?: string, backupPath?: string): Workspace {
    const workspace = this.get(id);
    if (!workspace) throw new Error('The workspace is no longer registered.');
    const update = { ...workspace, localDatabaseName: name === undefined ? undefined : validateLocalDatabaseName(name), backupPath };
    if (!existsSync(this.databasePath(update))) throw new Error('The selected local database is missing.');
    this.save({ ...this.registry, workspaces: this.registry.workspaces.map(item => item.id === id ? update : item) });
    return update;
  }
  activate(workspace: Workspace): void { this.setActive(workspace); }
  setActive(workspace?: Workspace | null): void {
    if (workspace && !this.get(workspace.id)) throw new Error('The workspace is not registered.');
    this.save({ ...this.registry, activeId: workspace?.id ?? null });
  }
  private save(registry: Registry): void {
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    writeFileSync(temporary, JSON.stringify(registry, null, 2), { mode: 0o600, flag: 'wx', flush: true });
    renameSync(temporary, this.file);
    this.registry = registry;
  }
}
