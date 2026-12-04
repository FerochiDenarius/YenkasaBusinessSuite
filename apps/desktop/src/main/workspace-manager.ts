import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve, relative, isAbsolute, sep } from 'node:path';

export type Workspace = { id: string; industryId: string; directory: string; createdAt: string; backupPath?: string };
type Registry = { schemaVersion: 1; activeId: string | null; workspaces: Workspace[] };

export class WorkspaceManager {
  private registry: Registry;
  private readonly file: string;
  constructor(readonly root: string) {
    mkdirSync(root, { recursive: true });
    this.file = join(root, 'workspaces.json');
    this.registry = existsSync(this.file) ? JSON.parse(readFileSync(this.file, 'utf8')) : { schemaVersion: 1, activeId: null, workspaces: [] };
    if (this.registry.schemaVersion !== 1 || !Array.isArray(this.registry.workspaces)) throw new Error('Unsupported workspace registry.');
    const ids = new Set<string>();
    const industries = new Set<string>();
    for (const workspace of this.registry.workspaces) {
      this.path(workspace);
      if (ids.has(workspace.id) || industries.has(workspace.industryId)) throw new Error('Duplicate workspace registry entries require recovery.');
      ids.add(workspace.id); industries.add(workspace.industryId);
    }
    if (this.registry.activeId && !ids.has(this.registry.activeId)) throw new Error('Active workspace is missing.');
  }
  list(): Workspace[] { return structuredClone(this.registry.workspaces); }
  active(): Workspace | undefined { return this.list().find(item => item.id === this.registry.activeId); }
  path(workspace: Workspace): string {
    const path = resolve(this.root, workspace.directory);
    const rel = relative(this.root, path);
    if (isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`)) throw new Error('Invalid workspace directory.');
    return path;
  }
  adopt(industryId: string, directory: string, backupPath: string): Workspace {
    const existing = this.registry.workspaces.find(item => item.industryId === industryId);
    if (existing) {
      if (resolve(this.path(existing)) !== resolve(this.root, directory)) throw new Error(`Two existing ${industryId} workspaces need manual reconciliation. Neither was modified.`);
      return existing;
    }
    if (!backupPath || !existsSync(backupPath)) throw new Error('A verified backup is required before adopting an existing workspace.');
    return this.add(industryId, directory, backupPath);
  }
  ensure(industryId: string): Workspace {
    if (!/^[A-Z][A-Z0-9_]{1,80}$/.test(industryId)) throw new Error('Invalid industry identifier.');
    return this.registry.workspaces.find(item => item.industryId === industryId) ?? this.add(industryId, `workspaces/${industryId}`);
  }
  private add(industryId: string, directory: string, backupPath?: string): Workspace {
    const workspace = { id: randomUUID(), industryId, directory, createdAt: new Date().toISOString(), backupPath };
    mkdirSync(this.path(workspace), { recursive: true });
    this.registry.workspaces.push(workspace); this.save(); return workspace;
  }
  activate(workspace: Workspace): void { this.setActive(workspace); }
  setActive(workspace?: Workspace | null): void { this.registry.activeId = workspace?.id ?? null; this.save(); }
  private save(): void {
    const temporary = `${this.file}.tmp`;
    writeFileSync(temporary, JSON.stringify(this.registry, null, 2), { mode: 0o600 });
    renameSync(temporary, this.file);
  }
}
