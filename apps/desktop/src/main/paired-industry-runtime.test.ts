import { describe, expect, it, vi } from 'vitest';
import { PairedIndustryRuntime } from './paired-industry-runtime';
const workspace = { id: 'w', industryId: 'BEVERAGE_WATER_MANUFACTURING', dataDirectory: '/w' };
const endpoint = (port: number) => ({ port, workspaceId: workspace.id, industryId: workspace.industryId });
describe('paired runtime', () => {
  it('starts authority first and stops dependent first', async () => {
    const calls: string[] = [];
    const authority = { start: async () => { calls.push('authority start'); return endpoint(1234); }, stop: async () => { calls.push('authority stop'); } };
    const runtime = { start: async () => { calls.push('runtime start'); return endpoint(1235); }, stop: async () => { calls.push('runtime stop'); } };
    let token = '';
    const pair = new PairedIndustryRuntime(env => { token = env.YENKASA_IDENTITY_AUTHORITY_TOKEN; return authority; }, env => {
      expect(env.YENKASA_IDENTITY_AUTHORITY_TOKEN).toBe(token);
      expect(env.YENKASA_IDENTITY_AUTHORITY_PORT).toBe('1234');
      return runtime;
    });
    expect(await pair.start(workspace)).toEqual(endpoint(1235));
    expect(pair.ready).toBe(true);
    await pair.stop();
    expect(pair.ready).toBe(false);
    expect(calls).toEqual(['authority start', 'runtime start', 'runtime stop', 'authority stop']);
  });
  it('cleans up failed startup', async () => {
    const authority = { start: async () => endpoint(1234), stop: vi.fn(async () => {}) };
    const runtime = { start: async () => { throw new Error('failed'); }, stop: vi.fn(async () => {}) };
    const pair = new PairedIndustryRuntime(() => authority, () => runtime);
    await expect(pair.start(workspace)).rejects.toThrow('failed');
    expect(runtime.stop).toHaveBeenCalledOnce();
    expect(authority.stop).toHaveBeenCalledOnce();
  });
  it('retains an unsuccessful child until cleanup can be retried', async () => {
    const authority = { start: async () => endpoint(1234), stop: vi.fn(async () => {}) };
    const runtime = { start: async () => { throw new Error('failed'); },
      stop: vi.fn(async () => {}).mockRejectedValueOnce(new Error('busy')) };
    const pair = new PairedIndustryRuntime(() => authority, () => runtime);
    await expect(pair.start(workspace)).rejects.toThrow('startup and cleanup failed');
    expect(pair.ready).toBe(false);
    expect(authority.stop).not.toHaveBeenCalled();
    await expect(pair.start(workspace)).rejects.toThrow('already owned');
    await pair.stop();
    expect(runtime.stop).toHaveBeenCalledTimes(2);
    expect(authority.stop).toHaveBeenCalledOnce();
  });
});
