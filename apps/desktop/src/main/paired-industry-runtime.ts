import { IndustryAuthorityContext } from './industry-authority-context';
import { assertRuntimeEndpoint, type IndustryRuntime, type RuntimeWorkspace, type RuntimeEndpoint } from './industry-runtime-contract';

type Factory = (environment: Record<string, string>) => IndustryRuntime;

/** Own both processes; stop the dependent runtime before its authority. */
export class PairedIndustryRuntime implements IndustryRuntime {
  private context?: IndustryAuthorityContext;
  private authority?: IndustryRuntime;
  private runtime?: IndustryRuntime;
  private active = false;
  constructor(private readonly authorityFactory: Factory, private readonly runtimeFactory: Factory) {}

  get ready(): boolean { return this.active; }

  async start(workspace: RuntimeWorkspace): Promise<RuntimeEndpoint> {
    if (this.context) throw new Error('Runtime pair already owned');
    const context = new IndustryAuthorityContext(workspace.id);
    this.context = context;
    try {
      this.authority = this.authorityFactory(context.authorityEnvironment(workspace.id));
      const endpoint = await this.authority.start(workspace);
      assertRuntimeEndpoint(endpoint, workspace);
      context.bindPort(workspace.id, endpoint.port);
      this.runtime = this.runtimeFactory(context.runtimeEnvironment(workspace.id));
      const result = await this.runtime.start(workspace);
      assertRuntimeEndpoint(result, workspace);
      if (result.port === endpoint.port) throw new Error('Runtime port collision');
      this.active = true;
      return result;
    } catch (error) {
      try { await this.stop(); }
      catch (cleanup) { throw new AggregateError([error, cleanup], 'Runtime pair startup and cleanup failed'); }
      throw error;
    }
  }

  async testCloudConnection(payload: unknown): Promise<Response> {
    if (!this.active || !this.context) throw new Error('Identity authority unavailable');
    const env = this.context.runtimeEnvironment(this.context.workspaceId);
    return fetch('http://127.0.0.1:' + env.YENKASA_IDENTITY_AUTHORITY_PORT + '/api/cloud/test', {
      method: 'POST', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + env.YENKASA_IDENTITY_AUTHORITY_TOKEN, 'X-Cloud-Test': 'true' },
      body: JSON.stringify(payload),
    });
  }

  async auth(operation: 'login' | 'owner-login' | 'logout' | 'introspect' | 'activation-status' | 'activate-device', payload: unknown): Promise<unknown> {
    const runtime = this.runtime as (IndustryRuntime & { auth?: (operation: 'login' | 'owner-login' | 'logout' | 'introspect' | 'activation-status' | 'activate-device', payload: unknown) => Promise<unknown> }) | undefined;
    if (!runtime?.auth) throw new Error('Authentication runtime unavailable');
    return runtime.auth(operation, payload);
  }

  async setup(operation: string, payload: unknown, ownerSession: string): Promise<unknown> {
    const runtime = this.runtime as (IndustryRuntime & { setup?: (operation: string, payload: unknown, ownerSession: string) => Promise<unknown> }) | undefined;
    if (!runtime?.setup) throw new Error('Setup runtime unavailable');
    return runtime.setup(operation, payload, ownerSession);
  }

  async subscription(operation: string, payload: unknown, session: string): Promise<unknown> {
    const runtime = this.runtime as (IndustryRuntime & { subscription?: (operation: string, payload: unknown, session: string) => Promise<unknown> }) | undefined;
    if (!runtime?.subscription) throw new Error('Subscription runtime unavailable');
    return runtime.subscription(operation, payload, session);
  }

  async catalog(operation: string, branchId: string, payload: unknown, session: string): Promise<unknown> {
    const runtime = this.runtime as (IndustryRuntime & { catalog?: (op: string, branch: string, data: unknown, token: string) => Promise<unknown> }) | undefined;
    if (!this.ready || !runtime?.catalog) throw new Error('Catalog runtime unavailable');
    return runtime.catalog(operation, branchId, payload, session);
  }

  async stop(): Promise<void> {
    this.active = false;
    if (this.runtime) {
      await this.runtime.stop();
      this.runtime = undefined;
    }
    if (this.authority) {
      await this.authority.stop();
      this.authority = undefined;
    }
    this.context?.close();
    this.context = undefined;
  }
}
