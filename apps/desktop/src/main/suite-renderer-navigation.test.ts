import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('uses the current Suite renderer for initial launch and both industry-switch routes', () => {
  const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  expect(source).toContain('function loadSuiteRenderer(');
  expect(source).toContain('await loadSuiteRenderer(window, configureIndustry)');
  expect(source.match(/void loadSuiteRenderer\(window\)/g)).toHaveLength(2);
  expect(source).not.toContain("query: { chooseWorkspace: '1' }");
  expect(source).toMatch(/function loadSuiteRenderer[\s\S]*?ELECTRON_RENDERER_URL[\s\S]*?window\.loadURL\(url\.href\)/);
});
