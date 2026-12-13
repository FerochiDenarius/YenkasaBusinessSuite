import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('prefers the current bundled Builders Stock and blocks old package downloads and rollback', () => {
  const main = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
  const launcher = readFileSync(new URL('../renderer/IndustryLauncherPage.tsx', import.meta.url), 'utf8');
  const renderer = readFileSync(new URL('../renderer/main.tsx', import.meta.url), 'utf8');
  expect(main).toMatch(/async function resolveIndustryEntry[\s\S]*?if \(usesBundledBuilders\(industryId\)\) return \{ version: app.getVersion\(\)/);
  expect(main.match(/if \(usesBundledBuilders\(industryId\)\) throw new Error/g)).toHaveLength(3);
  expect(launcher).toContain('window.desktopBridge?.bundledBuilders');
  expect(renderer).toContain("get('bundledBuilders') === '1'");
});
