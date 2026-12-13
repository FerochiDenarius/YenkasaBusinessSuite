import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { IndustryDatabaseConfigurationPage } from './IndustryDatabaseConfigurationPage';
import type { IndustryProfile } from './api';

it('shows the restored connection form for every industry and gates continuation', () => {
  const industries: IndustryProfile[] = [
    'SCHOOL_MANAGEMENT', 'BLOCK_FACTORY_MANUFACTURING',
    'BUILDERS_STOCK_MANAGEMENT', 'BEVERAGE_WATER_MANUFACTURING',
  ];
  for (const industry of industries) {
    const markup = renderToStaticMarkup(<IndustryDatabaseConfigurationPage
      industry={industry} cloudConfigured={false} onContinue={() => undefined} />);
    expect(markup).toContain('Connect to Supabase');
    expect(markup).toContain('Setup Instructions');
    expect(markup).toContain('Supabase Connection Details');
    expect(markup).toContain('Test Connection');
    expect(markup).toContain('Save and Continue');
    expect(markup).toMatch(/data-testid="cloud-save" disabled=""/);
    expect(markup).not.toContain('Available Databases');
    expect(markup).not.toContain('Recover Database');
  }
});
