import { randomBytes } from 'node:crypto';

export class IndustryAuthorityContext {
  private readonly credential = randomBytes(32).toString('hex');
  private port?: number;
  private closed = false;
  constructor(readonly workspaceId: string) {
    if (!workspaceId.trim()) throw new Error('Workspace identity required');
  }
  private assertWorkspace(workspaceId: string): void {
    if (this.closed || workspaceId !== this.workspaceId) throw new Error('Identity authority context unavailable');
  }
  authorityEnvironment(workspaceId: string): Record<string, string> {
    this.assertWorkspace(workspaceId);
    return { YENKASA_IDENTITY_AUTHORITY_TOKEN: this.credential };
  }
  bindPort(workspaceId: string, port: number): void {
    this.assertWorkspace(workspaceId);
    if (this.port !== undefined || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid authority port binding');
    this.port = port;
  }
  runtimeEnvironment(workspaceId: string): Record<string, string> {
    this.assertWorkspace(workspaceId);
    if (this.port === undefined) throw new Error('Identity authority not ready');
    return { YENKASA_IDENTITY_AUTHORITY_TOKEN: this.credential, YENKASA_IDENTITY_AUTHORITY_PORT: String(this.port) };
  }
  close(): void {
    this.closed = true;
    this.port = undefined;
  }
}
