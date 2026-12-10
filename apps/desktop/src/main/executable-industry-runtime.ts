import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { createInterface } from 'node:readline';
import { assertRuntimeEndpoint, type IndustryRuntime, type RuntimeEndpoint, type RuntimeWorkspace } from './industry-runtime-contract';

/** Runtime protocol: first stdout line is JSON {port}; authenticated /health returns RuntimeEndpoint. */
export class ExecutableIndustryRuntime implements IndustryRuntime {
  private child?: ChildProcess;
  constructor(private readonly resolveExecutable: () => Promise<string>, private readonly timeoutMs = 30000) {}

  async start(workspace: RuntimeWorkspace): Promise<RuntimeEndpoint> {
    if (this.child) throw new Error('Runtime already owned');
    const executable = await this.resolveExecutable();
    if (!isAbsolute(executable) || !isAbsolute(workspace.dataDirectory)) throw new Error('Absolute runtime paths required');
    const token = randomBytes(32).toString('hex');
    const env: NodeJS.ProcessEnv = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (['PATH','SYSTEMROOT','WINDIR','TEMP','TMP','HOME','USERPROFILE','LANG','LC_ALL'].includes(key.toUpperCase())) env[key] = value;
    }
    Object.assign(env, { YENKASA_WORKSPACE_ID: workspace.id, YENKASA_WORKSPACE_INDUSTRY: workspace.industryId,
      YENKASA_DATA_DIR: workspace.dataDirectory, YENKASA_INTERNAL_TOKEN: token });
    const child = spawn(executable, [], { cwd: workspace.dataDirectory, env, shell: false, windowsHide: true, stdio: ['pipe','pipe','ignore'] });
    this.child = child;
    const lines = createInterface({ input: child.stdout! });
    const deadline = Date.now() + this.timeoutMs;
    const port = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Runtime announcement timeout')), this.timeoutMs);
      const cleanup = () => { clearTimeout(timer); child.off('exit', exited); };
      const exited = () => { cleanup(); reject(new Error('Runtime exited before readiness')); };
      child.once('exit', exited);
      child.on('error', error => { cleanup(); reject(error); });
      lines.once('line', line => {
        cleanup();
        try {
          const value = JSON.parse(line).port;
          if (!Number.isInteger(value) || value < 1 || value > 65535) throw new Error('Invalid runtime port');
          resolve(value);
        } catch (error) { reject(error); }
      });
    });
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error('Runtime exited before readiness');
      try {
        const response = await fetch('http://127.0.0.1:' + port + '/health', {
          headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(1000),
        });
        if (response.ok) {
          const endpoint = await response.json() as RuntimeEndpoint;
          assertRuntimeEndpoint(endpoint, workspace);
          if (endpoint.port !== port) throw new Error('Runtime port mismatch');
          return endpoint;
        }
      } catch { /* Retry until bounded readiness deadline. */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('Runtime readiness timeout');
  }

  async stop(): Promise<void> {
    const child = this.child;
    if (!child) return;
    if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) { this.child = undefined; return; }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { child.off('exit', exited); reject(new Error('Runtime shutdown timeout')); }, 10000);
      const exited = () => { clearTimeout(timer); resolve(); };
      child.once('exit', exited);
      child.stdin?.end();
      child.kill();
    });
    this.child = undefined;
  }
}
