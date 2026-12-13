import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, resolve, relative, isAbsolute, sep } from 'node:path';

export const legacyDatabaseName = 'yenkasa-local.db';
export type DatabaseManifest = {
  schemaVersion: 1;
  organizationId: string;
  workspaceId: string | null;
  observedAt: string;
  cloud?: { projectRef: string; databaseName: string };
};
function validateManifest(value: DatabaseManifest): void {
  const identifier = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 &&
    v.length <= max && v.trim() === v && !/[\u0000-\u001f]/.test(v);
  if (!value || value.schemaVersion !== 1 || !identifier(value.organizationId, 128) ||
      (value.workspaceId !== null && !identifier(value.workspaceId, 36)) ||
      typeof value.observedAt !== 'string' || !Number.isFinite(Date.parse(value.observedAt)) ||
      Object.keys(value).some(k => !['schemaVersion','organizationId','workspaceId','observedAt','cloud'].includes(k)) ||
      (value.cloud !== undefined && (!value.cloud || !identifier(value.cloud.projectRef, 128) ||
        !identifier(value.cloud.databaseName, 128) ||
        Object.keys(value.cloud).some(k => !['projectRef','databaseName'].includes(k))))) {
    throw new Error('Invalid database manifest; recovery review is required.');
  }
}
export type Workspace = {
  id: string; industryId: string; directory: string; createdAt: string;
  localDatabaseName?: string; backupPath?: string; manifest?: DatabaseManifest;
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
    const previous = `${this.file}.previous`;
    if (!existsSync(this.file) && !existsSync(previous)) {
      this.registry = { schemaVersion: 1, activeId: null, workspaces: [] };
      return;
    }
    try {
      this.registry = this.readRegistry(this.file);
    } catch {
      const recovered = this.readRegistry(previous);
      const temporary = `${this.file}.${randomUUID()}.recovery.tmp`;
      try {
        if (existsSync(this.file)) {
          writeFileSync(`${this.file}.corrupt.${randomUUID()}`, readFileSync(this.file),
            { mode: 0o600, flag: 'wx', flush: true });
        }
        writeFileSync(temporary, JSON.stringify(recovered, null, 2),
          { mode: 0o600, flag: 'wx', flush: true });
        renameSync(temporary, this.file);
        this.registry = recovered;
      } finally {
        if (existsSync(temporary)) unlinkSync(temporary);
      }
    }
  }
  private readRegistry(file: string): Registry {
    if (!lstatSync(file).isFile()) throw new Error('Invalid workspace registry file.');
    const registry = JSON.parse(readFileSync(file, 'utf8')) as Registry;
    if (registry.schemaVersion !== 1 || !Array.isArray(registry.workspaces)) throw new Error('Unsupported workspace registry.');
    const ids = new Set<string>();
    const directories = new Set<string>();
    for (const workspace of registry.workspaces) {
      const directory = this.path(workspace).toLowerCase();
      if (!/^[a-z0-9-]{1,128}$/i.test(workspace.id) || ids.has(workspace.id.toLowerCase()) || directories.has(directory)) {
        throw new Error('Duplicate or invalid workspace registry entries require recovery.');
      }
      this.databaseName(workspace);
      if (workspace.manifest !== undefined) validateManifest(workspace.manifest);
      ids.add(workspace.id.toLowerCase());
      directories.add(directory);
    }
    if (registry.activeId && !registry.workspaces.some(item => item.id === registry.activeId)) throw new Error('Active workspace is missing.');
    return registry;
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
  adopt(industryId: string, directory: string, backupPath: string, id = randomUUID() as string): Workspace {
    const existing = this.list().find(item => this.path(item) === resolve(this.root, directory));
    if (existing) {
      if (existing.industryId !== industryId) throw new Error('Workspace industry does not match its registry.');
      return existing;
    }
    if (!backupPath || !existsSync(backupPath)) throw new Error('A verified backup is required before adopting an existing workspace.');
    return this.register({ id, industryId, directory, createdAt: new Date().toISOString(), backupPath });
  }
  allocate(industryId: string, localDatabaseName: string): Workspace {
    if (!/^[A-Z][A-Z0-9_]{1,80}$/.test(industryId)) throw new Error('Invalid industry identifier.');
    const id = randomUUID();
    return { id, industryId, directory: `workspaces/${id}`, createdAt: new Date().toISOString(),
      localDatabaseName: validateLocalDatabaseName(localDatabaseName) };
  }
  register(workspace: Workspace): Workspace {
    const directory = this.path(workspace);
    if (workspace.manifest !== undefined) validateManifest(workspace.manifest);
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
  recordDatabaseObservation(id: string, manifest: DatabaseManifest): Workspace {
    validateManifest(manifest);
    const workspace = this.get(id);
    if (!workspace) throw new Error('The workspace is no longer registered.');
    const previous = workspace.manifest;
    if (previous && (previous.organizationId !== manifest.organizationId ||
        (previous.workspaceId !== null && previous.workspaceId !== manifest.workspaceId) ||
        (previous.cloud && (!manifest.cloud || previous.cloud.projectRef !== manifest.cloud.projectRef ||
          previous.cloud.databaseName !== manifest.cloud.databaseName)))) {
      throw new Error('Database manifest identity changed; authorized recovery is required.');
    }
    const update = { ...workspace, manifest: structuredClone(manifest) };
    this.save({ ...this.registry, workspaces: this.registry.workspaces.map(item => item.id === id ? update : item) });
    return structuredClone(update);
  }
  // Both inputs must originate from trusted database inspection, not renderer claims.
  restoreManifest(id: string, local: { organizationId: string; workspaceId: string; industryId: string },
    cloud: { schemaVersion: number; organizationId: string; workspaceId: string; industryId: string;
      projectRef: string; databaseName: string; generation: number; recordedAt: string }): Workspace {
    const workspace = this.get(id);
    if (!workspace || !existsSync(this.databasePath(workspace)) ||
        cloud.schemaVersion !== 1 || !Number.isSafeInteger(cloud.generation) || cloud.generation < 1 ||
        !local.workspaceId || local.organizationId !== cloud.organizationId ||
        local.workspaceId !== cloud.workspaceId || local.industryId !== cloud.industryId ||
        workspace.industryId !== local.industryId) {
      throw new Error('Manifest restoration requires matching verified database identities.');
    }
    return this.recordDatabaseObservation(id, {
      schemaVersion: 1, organizationId: local.organizationId, workspaceId: local.workspaceId,
      observedAt: cloud.recordedAt, cloud: { projectRef: cloud.projectRef, databaseName: cloud.databaseName },
    });
  }
  activate(workspace: Workspace): void { this.setActive(workspace); }
  setActive(workspace?: Workspace | null): void {
    if (workspace && !this.get(workspace.id)) throw new Error('The workspace is not registered.');
    this.save({ ...this.registry, activeId: workspace?.id ?? null });
  }
  private save(registry: Registry): void {
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    writeFileSync(temporary, JSON.stringify(registry, null, 2), { mode: 0o600, flag: 'wx', flush: true });
    try {
      if (existsSync(this.file)) {
        const backup = `${this.file}.previous`;
        const backupTemporary = `${backup}.${randomUUID()}.tmp`;
        try {
          writeFileSync(backupTemporary, JSON.stringify(this.registry, null, 2), { mode: 0o600, flag: 'wx', flush: true });
          renameSync(backupTemporary, backup);
        } finally {
          if (existsSync(backupTemporary)) unlinkSync(backupTemporary);
        }
      }
      renameSync(temporary, this.file);
      this.registry = structuredClone(registry);
    } finally {
      if (existsSync(temporary)) unlinkSync(temporary);
    }
  }
}
