import { describe, expect, it, vi } from 'vitest';
import { IndustryRuntimeManager } from './industry-runtime-manager';
import type { RuntimeWorkspace } from './industry-runtime-contract';

const a = { id: 'a', industryId: 'SCHOOL_MANAGEMENT', dataDirectory: '/a' };
const b = { id: 'b', industryId: 'BEVERAGE_WATER_MANUFACTURING', dataDirectory: '/b' };
function fixture() {
  const calls: string[] = [];
  let failStart = false, failStop = false, wrongIdentity = false;
  const factory = vi.fn((w: RuntimeWorkspace) => ({
    async start() {
      calls.push('start:' + w.id);
      if (w.id === 'b' && failStart) throw new Error('startup failed');
      return { port: 8765, workspaceId: w.id === 'b' && wrongIdentity ? 'wrong' : w.id, industryId: w.industryId };
    },
    async stop() {
      calls.push('stop:' + w.id);
      if (failStop) throw new Error('shutdown failed');
    },
  }));
  return { manager: new IndustryRuntimeManager(factory), calls, factory,
    failStart: () => { failStart = true; }, failStop: () => { failStop = true; },
    wrongIdentity: () => { wrongIdentity = true; } };
}

describe('industry runtime manager', () => {
  it('switches only after shutdown and reuses the same workspace', async () => {
    const f = fixture();
    await f.manager.activate(a);
    await f.manager.activate(a);
    await f.manager.activate(b);
    expect(f.calls).toEqual(['start:a', 'stop:a', 'start:b']);
    expect(f.manager.endpoint?.workspaceId).toBe('b');
    await f.manager.stop();
    expect(f.manager.endpoint).toBeUndefined();
  });
  it('recovers the previous runtime on startup failure', async () => {
    const f = fixture();
    await f.manager.activate(a);
    f.failStart();
    await expect(f.manager.activate(b)).rejects.toThrow('startup failed');
    expect(f.calls).toEqual(['start:a', 'stop:a', 'start:b', 'stop:b', 'start:a']);
    expect(f.manager.endpoint?.workspaceId).toBe('a');
  });
  it('rejects mismatched workspace and recovers', async () => {
    const f = fixture();
    await f.manager.activate(a);
    f.wrongIdentity();
    await expect(f.manager.activate(b)).rejects.toThrow('identity mismatch');
    expect(f.manager.endpoint?.workspaceId).toBe('a');
  });
  it('does not start another runtime when shutdown fails', async () => {
    const f = fixture();
    await f.manager.activate(a);
    f.failStop();
    await expect(f.manager.activate(b)).rejects.toThrow('shutdown failed');
    expect(f.factory).toHaveBeenCalledTimes(1);
    expect(f.manager.endpoint).toBeUndefined();
  });
  it('rejects concurrent lifecycle operations', async () => {
    const f = fixture();
    const pending = f.manager.activate(a);
    await expect(f.manager.activate(b)).rejects.toThrow('busy');
    await pending;
    expect(f.manager.endpoint?.workspaceId).toBe('a');
  });
});
