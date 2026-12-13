import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { CloudDatabaseSetupPage } from './CloudDatabaseSetupPage';

it('opens the manual PostgreSQL form directly for each industry', () => {
  for (const industry of ['SCHOOL_MANAGEMENT', 'BUILDERS_STOCK_MANAGEMENT', 'BEVERAGE_WATER_MANUFACTURING'] as const) {
    const markup = renderToStaticMarkup(<CloudDatabaseSetupPage industry={industry} />);
    expect(markup).toContain('Database Configuration');
    expect(markup).toContain('Database Host');
    expect(markup).toContain('Database Password');
    expect(markup).toContain('Test Connection');
    expect(markup).toContain('Save and Continue');
    expect(markup).not.toContain('Available Databases');
    expect(markup).not.toContain('Recover Database');
    expect(markup).toMatch(/data-testid="cloud-save" disabled=""/);
  }
});

it('does not route the industry launcher through the database picker', () => {
  const source = readFileSync(new URL('./CoreLauncherApp.tsx', import.meta.url), 'utf8');
  expect(source).not.toContain('AvailableDatabasesPage');
  expect(source).toContain('bridge.workspace.open(industry)');
});
