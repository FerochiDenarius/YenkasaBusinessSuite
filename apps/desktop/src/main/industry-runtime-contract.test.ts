import { describe, expect, it } from 'vitest';
import { assertRuntimeEndpoint } from './industry-runtime-contract';

const workspace = { id: 'workspace-a', industryId: 'BEVERAGE_WATER_MANUFACTURING', dataDirectory: '/workspace-a' };
const endpoint = { port: 8765, workspaceId: workspace.id, industryId: workspace.industryId };

describe('industry runtime contract', () => {
  it('accepts a matching endpoint', () => {
    expect(() => assertRuntimeEndpoint(endpoint, workspace)).not.toThrow();
  });
  it('rejects another workspace or industry', () => {
    expect(() => assertRuntimeEndpoint({ ...endpoint, workspaceId: 'workspace-b' }, workspace)).toThrow();
    expect(() => assertRuntimeEndpoint({ ...endpoint, industryId: 'SCHOOL_MANAGEMENT' }, workspace)).toThrow();
  });
  it('rejects invalid ports', () => {
    for (const port of [0, -1, 65536, 1.5, NaN]) {
      expect(() => assertRuntimeEndpoint({ ...endpoint, port }, workspace)).toThrow();
    }
  });
});
