import { assertRuntimeEndpoint, type IndustryRuntime, type RuntimeEndpoint, type RuntimeWorkspace } from './industry-runtime-contract';

type Active = { runtime: IndustryRuntime; workspace: RuntimeWorkspace; endpoint?: RuntimeEndpoint };

/** Serializes lifecycle operations; never starts another runtime until stop succeeds. */
export class IndustryRuntimeManager {
  private active?: Active;
  private busy = false;
  constructor(private readonly factory: (workspace: RuntimeWorkspace) => IndustryRuntime) {}

  get endpoint(): RuntimeEndpoint | undefined {
    return this.busy || !this.active?.endpoint ? undefined : { ...this.active.endpoint };
  }

  private async stopOwned(): Promise<void> {
    if (!this.active) return;
    this.active.endpoint = undefined;
    await this.active.runtime.stop();
    this.active = undefined;
  }

  private async startOwned(workspace: RuntimeWorkspace): Promise<RuntimeEndpoint> {
    const runtime = this.factory(workspace);
    this.active = { runtime, workspace };
    try {
      const endpoint = await runtime.start(workspace);
      assertRuntimeEndpoint(endpoint, workspace);
      this.active.endpoint = { ...endpoint };
      return { ...endpoint };
    } catch (error) {
      try { await this.stopOwned(); }
      catch (cleanupError) { throw new AggregateError([error, cleanupError], 'Runtime startup and cleanup failed'); }
      throw error;
    }
  }

  async activate(input: RuntimeWorkspace): Promise<RuntimeEndpoint> {
    if (this.busy) throw new Error('Runtime lifecycle is busy');
    const workspace = { ...input };
    if (!workspace.id || !workspace.industryId || !workspace.dataDirectory) throw new Error('Incomplete workspace');
    this.busy = true;
    try {
      const previous = this.active?.endpoint ? this.active.workspace : undefined;
      if (previous && previous.id === workspace.id && previous.industryId === workspace.industryId &&
          previous.dataDirectory === workspace.dataDirectory) return { ...this.active!.endpoint! };
      await this.stopOwned();
      try { return await this.startOwned(workspace); }
      catch (error) {
        if (previous && !this.active) {
          try { await this.startOwned(previous); }
          catch (recoveryError) { throw new AggregateError([error, recoveryError], 'Runtime switch and recovery failed'); }
        }
        throw error;
      }
    } finally { this.busy = false; }
  }

  async stop(): Promise<void> {
    if (this.busy) throw new Error('Runtime lifecycle is busy');
    this.busy = true;
    try { await this.stopOwned(); }
    finally { this.busy = false; }
  }
}
