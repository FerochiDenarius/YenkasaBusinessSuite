import { describe, expect, it } from 'vitest';
import { selectLocalLaunchCandidate, type LocalLaunchCandidate } from './direct-workspace-selection';

describe('direct industry workspace selection', () => {
  for (const industry of ['SCHOOL_MANAGEMENT', 'BUILDERS_STOCK_MANAGEMENT', 'BEVERAGE_WATER_MANUFACTURING']) {
    it(`prefers existing records over a newly registered empty database: ${industry}`, () => {
      const empty: LocalLaunchCandidate = { directory: 'workspaces/new-id', registeredId: 'new-id', state: 'pending' };
      const original: LocalLaunchCandidate = { directory: `workspaces/${industry}`, state: 'existing' };
      expect(selectLocalLaunchCandidate([empty, original])).toEqual(original);
      expect(selectLocalLaunchCandidate([original, empty])).toEqual(original);
    });
  }
  it('preserves a sole pending workspace and distinguishes a true first install', () => {
    const pending: LocalLaunchCandidate = { directory: 'workspaces/first', state: 'pending' };
    expect(selectLocalLaunchCandidate([pending])).toEqual(pending);
    expect(selectLocalLaunchCandidate([])).toBeUndefined();
  });
  it('refuses to guess between two populated databases or unreadable data', () => {
    const original: LocalLaunchCandidate = { directory: 'old', state: 'existing' };
    expect(() => selectLocalLaunchCandidate([original, { directory: 'other', state: 'existing' }])).toThrow(/Multiple local organizations/);
    expect(() => selectLocalLaunchCandidate([{ directory: 'broken', state: 'invalid' }])).toThrow(/No new database/);
    expect(() => selectLocalLaunchCandidate([{ directory: 'a', state: 'pending' }, { directory: 'b', state: 'pending' }])).toThrow(/Multiple unfinished/);
  });
});
