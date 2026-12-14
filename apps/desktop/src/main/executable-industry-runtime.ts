import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';
import { assertRuntimeEndpoint, type IndustryRuntime, type RuntimeEndpoint, type RuntimeWorkspace } from './industry-runtime-contract';
import { recordRuntimeDiagnostic, runtimeFailure } from './runtime-diagnostics';

/** Runtime protocol: first stdout line is JSON {port}; authenticated /health returns RuntimeEndpoint. */
export class ExecutableIndustryRuntime implements IndustryRuntime {
  private child?: ChildProcess;
  private connection?: { port: number; token: string };
  constructor(private readonly resolveExecutable: (workspace: RuntimeWorkspace) => Promise<string>, private readonly timeoutMs = 30000, private readonly authorityEnvironment?: { YENKASA_IDENTITY_AUTHORITY_TOKEN: string; YENKASA_IDENTITY_AUTHORITY_PORT: string }, private readonly executableArgs: string[] = []) {}

  async start(workspace: RuntimeWorkspace): Promise<RuntimeEndpoint> {
    if (this.child) throw new Error('Runtime already owned');
    const executable = await this.resolveExecutable(workspace);
    if (!isAbsolute(executable) || !isAbsolute(workspace.dataDirectory)) throw new Error('Absolute runtime paths required');
    const token = randomBytes(32).toString('hex');
    const env: NodeJS.ProcessEnv = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (['PATH','SYSTEMROOT','WINDIR','TEMP','TMP','HOME','USERPROFILE','LANG','LC_ALL'].includes(key.toUpperCase())) env[key] = value;
    }
    Object.assign(env, { YENKASA_WORKSPACE_ID: workspace.id, YENKASA_WORKSPACE_INDUSTRY: workspace.industryId,
      YENKASA_DATA_DIR: workspace.dataDirectory, YENKASA_INTERNAL_TOKEN: token });
    if (this.authorityEnvironment) {
      const { YENKASA_IDENTITY_AUTHORITY_TOKEN: credential, YENKASA_IDENTITY_AUTHORITY_PORT: port } = this.authorityEnvironment;
      if (!/^[a-f0-9]{64}$/.test(credential) || !/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error('Invalid authority environment');
      env.YENKASA_IDENTITY_AUTHORITY_TOKEN = credential;
      env.YENKASA_IDENTITY_AUTHORITY_PORT = port;
    }
    const child = spawn(executable, this.executableArgs, { cwd: workspace.dataDirectory, env, shell: false, windowsHide: true, stdio: ['pipe','pipe','pipe'] });
    this.child = child;
    const lines = createInterface({ input: child.stdout! });
    let stderr = '';
    child.stderr?.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-8192); });
    const diagnosticDirectory = join(workspace.dataDirectory, 'runtime-logs');
    const report = (stage: string, error: Error) => {
      recordRuntimeDiagnostic(diagnosticDirectory, stage, stderr || error.message, child.exitCode, child.signalCode);
      console.error(`[industry-runtime] ${stage}: ${error.message}`);
      if (this.authorityEnvironment) {
        const code = /identity authority/i.test(error.message) ? 'AUTHORITY_UNAVAILABLE'
          : stage === 'health' ? 'HEALTH_FAILED' : child.exitCode !== null || child.signalCode !== null ? 'PROCESS_EXITED' : 'START_FAILED';
        void fetch(`http://127.0.0.1:${this.authorityEnvironment.YENKASA_IDENTITY_AUTHORITY_PORT}/internal/industry/diagnostics`, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(1500),
          headers: { Authorization: `Bearer ${this.authorityEnvironment.YENKASA_IDENTITY_AUTHORITY_TOKEN}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ event_id: randomUUID(), service: 'supervisor', code }),
        }).catch(() => undefined);
      }
      return error;
    };
    const deadline = Date.now() + this.timeoutMs;
    const port = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => { cleanup(); reject(report('announcement', new Error('Industry backend did not announce its port before the startup deadline.'))); }, this.timeoutMs);
      const cleanup = () => { clearTimeout(timer); child.off('close', exited); child.off('error', spawned); };
      const exited = (code: number | null, signal: NodeJS.Signals | null) => {
        cleanup(); reject(report('startup', runtimeFailure(stderr, 'startup', code, signal)));
      };
      const spawned = (error: Error) => { cleanup(); reject(report('spawn', new Error(`Industry backend could not start: ${error.message}`))); };
      child.once('close', exited);
      child.once('error', spawned);
      lines.once('line', line => {
        cleanup();
        try {
          const value = JSON.parse(line).port;
          if (!Number.isInteger(value) || value < 1 || value > 65535) throw new Error('Invalid runtime port');
          resolve(value);
        } catch { reject(report('announcement', new Error('Industry backend sent an invalid readiness announcement.'))); }
      });
    });
    let lastHealthFailure = 'no response';
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) throw report('health', runtimeFailure(stderr, 'health check', child.exitCode, child.signalCode));
      try {
        const response = await fetch('http://127.0.0.1:' + port + '/health', {
          headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(1000),
        });
        if (response.ok) {
          const endpoint = await response.json() as RuntimeEndpoint;
          assertRuntimeEndpoint(endpoint, workspace);
          if (endpoint.port !== port) throw new Error('Runtime port mismatch');
          this.connection = { port, token };
          return endpoint;
        }
        lastHealthFailure = `HTTP ${response.status}`;
      } catch (error) { lastHealthFailure = error instanceof Error ? error.name : 'unknown error'; }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw report('health', new Error(`Industry backend did not pass its authenticated health check before the startup deadline (last check: ${lastHealthFailure}).`));
  }

  async auth(operation: 'login' | 'owner-login' | 'logout' | 'introspect' | 'activation-status' | 'activate-device', payload: unknown): Promise<unknown> {
    const connection = this.connection;
    if (!connection || !this.child || this.child.exitCode !== null || this.child.signalCode !== null) throw new Error('Runtime unavailable');
    if (!['login', 'owner-login', 'logout', 'introspect', 'activation-status', 'activate-device'].includes(operation)) throw new Error('Invalid authentication operation');
    const response = await fetch(`http://127.0.0.1:${connection.port}/internal/auth/${operation}`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + connection.token, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { detail?: unknown } | null;
      throw new Error(typeof body?.detail === 'string' ? body.detail : `Authentication request failed (${response.status})`);
    }
    return response.json();
  }

  async setup(operation: string, payload: unknown, ownerSession: string): Promise<unknown> {
    const connection = this.connection;
    if (!connection || !this.child || this.child.exitCode !== null || this.child.signalCode !== null) throw new Error('Runtime unavailable');
    if (!['status','company','owner','owner-security','owner-login','owner-logout','create-branch','list-branches','roles','device',
      'list-staff','create-staff'].includes(operation)) throw new Error('Invalid setup operation');
    const response = await fetch(`http://127.0.0.1:${connection.port}/internal/setup/${operation}`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + connection.token, 'Content-Type': 'application/json', 'X-Owner-Session': ownerSession },
      body: JSON.stringify(payload), redirect: 'error', signal: AbortSignal.timeout(35000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { detail?: unknown } | null;
      throw new Error(typeof body?.detail === 'string' ? body.detail : `Setup request failed (${response.status})`);
    }
    return response.json();
  }

  async subscription(operation: string, payload: unknown, session: string): Promise<unknown> {
    const connection = this.connection;
    if (!connection || !this.child || this.child.exitCode !== null || this.child.signalCode !== null) throw new Error('Runtime unavailable');
    if (!['plans','history','entitlement','complete-setup','quote','evidence'].includes(operation)) throw new Error('Invalid subscription operation');
    const branchId = payload && typeof payload === 'object' && 'branchId' in payload && typeof payload.branchId === 'string'
      ? payload.branchId : '';
    const response = await fetch(`http://127.0.0.1:${connection.port}/internal/subscription/${operation}`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + connection.token, 'Content-Type': 'application/json', 'X-Industry-Session': session,
        ...(branchId ? { 'X-Branch-ID': branchId } : {}) },
      body: JSON.stringify(payload), redirect: 'error', signal: AbortSignal.timeout(35000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { detail?: unknown } | null;
      throw new Error(typeof body?.detail === 'string' ? body.detail : 'Subscription verification failed. Try again.');
    }
    return response.json();
  }

  async catalog(operation: string, branchId: string, payload: unknown, session: string): Promise<unknown> {
    const connection = this.connection;
    if (!connection || !this.child || this.child.exitCode !== null || this.child.signalCode !== null) throw new Error('Runtime unavailable');
    if (!['list-products', 'create-product', 'list-materials', 'create-material', 'list-movements', 'adjust-stock'].includes(operation)) {
      throw new Error('Invalid Beverage catalog operation');
    }
    const response = await fetch(`http://127.0.0.1:${connection.port}/internal/catalog/${operation}`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + connection.token, 'Content-Type': 'application/json', 'X-Industry-Session': session },
      body: JSON.stringify({ branchId, payload }), redirect: 'error', signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) {
      const message = await response.json().catch(() => null) as { detail?: unknown } | null;
      throw new Error(typeof message?.detail === 'string' ? message.detail : `Catalog request failed (${response.status})`);
    }
    return response.json();
  }

  async stop(): Promise<void> {
    this.connection = undefined;
    const child = this.child;
    if (!child) return;
    if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) { this.child = undefined; return; }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { child.off('exit', exited); reject(new Error('Runtime shutdown timeout')); }, 90000);
      const exited = () => { clearTimeout(timer); resolve(); };
      child.once('exit', exited);
      child.stdin?.end();
    });
    this.child = undefined;
  }
}
