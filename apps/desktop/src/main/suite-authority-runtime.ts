import { assertRuntimeEndpoint, type IndustryRuntime, type RuntimeEndpoint, type RuntimeWorkspace } from './industry-runtime-contract';

export interface SuiteAuthorityProcess {
  launch(workspace: RuntimeWorkspace, environment: Readonly<Record<string, string>>): Promise<number>;
  stop(): Promise<void>;
}

export class SuiteAuthorityRuntime implements IndustryRuntime {
  private owned = false;
  constructor(private readonly process: SuiteAuthorityProcess,
              private readonly environment: Readonly<Record<string, string>>,
              private readonly timeoutMs = 60000) {}

  async start(workspace: RuntimeWorkspace): Promise<RuntimeEndpoint> {
    if (this.owned) throw new Error('Authority process already owned');
    const credential = this.environment.YENKASA_IDENTITY_AUTHORITY_TOKEN;
    if (!credential || !/^[a-f0-9]{64}$/.test(credential)) throw new Error('Invalid authority credential');
    this.owned = true;
    const port = await this.process.launch(workspace, { YENKASA_IDENTITY_AUTHORITY_TOKEN: credential });
    const endpoint = { port, workspaceId: workspace.id, industryId: workspace.industryId };
    assertRuntimeEndpoint(endpoint, workspace);
    const deadline = Date.now() + this.timeoutMs;
    while (Date.now() < deadline) {
      try {
        const response = await fetch('http://127.0.0.1:' + port + '/internal/industry/identity/health', {
          headers: { Authorization: 'Bearer ' + credential }, redirect: 'error', signal: AbortSignal.timeout(1000),
        });
        if (response.ok) {
          const health = await response.json() as RuntimeEndpoint;
          assertRuntimeEndpoint(health, workspace);
          if (health.port !== port) throw new Error('Authority port mismatch');
          return health;
        }
      } catch { /* bounded readiness retry */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('Suite authority readiness timeout');
  }

  async stop(): Promise<void> {
    if (!this.owned) return;
    await this.process.stop();
    this.owned = false;
  }
}
