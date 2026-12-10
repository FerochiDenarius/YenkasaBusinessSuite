import { describe, expect, it, vi } from 'vitest';
import { createRuntimeFactory, independentIndustry } from './industry-runtime-selection';
const runtime = { start: vi.fn(), stop: vi.fn() };
const workspace = (industryId: string) => ({ id: 'a', industryId, dataDirectory: '/a' });
describe('runtime selection', () => {
  it('preserves existing industry backends', () => {
    const legacy = vi.fn(() => runtime), executable = vi.fn(() => runtime);
    const select = createRuntimeFactory(legacy, executable, false);
    for (const id of ['SCHOOL_MANAGEMENT', 'BUILDERS_STOCK_MANAGEMENT', 'BLOCK_FACTORY_MANUFACTURING']) {
      expect(select(workspace(id))).toBe(runtime);
    }
    expect(legacy).toHaveBeenCalledTimes(3);
    expect(executable).not.toHaveBeenCalled();
  });
  it('refuses independent runtime when disabled', () => {
    const legacy = vi.fn(() => runtime), executable = vi.fn(() => runtime);
    expect(() => createRuntimeFactory(legacy, executable, false)(workspace(independentIndustry))).toThrow('not enabled');
    expect(legacy).not.toHaveBeenCalled();
    expect(executable).not.toHaveBeenCalled();
  });
  it('selects executable runtime when enabled', () => {
    const legacy = vi.fn(() => runtime), executable = vi.fn(() => runtime);
    expect(createRuntimeFactory(legacy, executable, true)(workspace(independentIndustry))).toBe(runtime);
    expect(executable).toHaveBeenCalledTimes(1);
    expect(legacy).not.toHaveBeenCalled();
  });
});
