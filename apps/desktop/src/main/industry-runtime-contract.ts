/** Host-side contract only. Legacy local API remains the default until integration is enabled. */
export interface RuntimeWorkspace {
  readonly id: string;
  readonly industryId: string;
  readonly dataDirectory: string;
}

export interface RuntimeEndpoint {
  readonly port: number;
  readonly workspaceId: string;
  readonly industryId: string;
}

export interface IndustryRuntime {
  /** Resolve only after the owned process is ready for this workspace. */
  start(workspace: RuntimeWorkspace): Promise<RuntimeEndpoint>;
  /** Resolve only after owned processes have exited. */
  stop(): Promise<void>;
}

export function assertRuntimeEndpoint(
  endpoint: RuntimeEndpoint,
  workspace: RuntimeWorkspace,
): void {
  if (!Number.isInteger(endpoint.port) || endpoint.port < 1 || endpoint.port > 65535) {
    throw new Error('Invalid runtime port');
  }
  if (!workspace.id || !workspace.industryId ||
      endpoint.workspaceId !== workspace.id || endpoint.industryId !== workspace.industryId) {
    throw new Error('Runtime workspace identity mismatch');
  }
}
