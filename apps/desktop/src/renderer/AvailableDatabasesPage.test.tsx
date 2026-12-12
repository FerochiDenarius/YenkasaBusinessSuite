import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { AvailableDatabasesPage } from './AvailableDatabasesPage';

it('renders the organization selection table and separates creation from configuration', () => {
  const markup = renderToStaticMarkup(<AvailableDatabasesPage onConfigureNew={() => undefined} onSelected={() => undefined} />);

  expect(markup).toContain('Available Databases');
  expect(markup).toContain('Organization');
  expect(markup).toContain('Database');
  expect(markup).toContain('Industry');
  expect(markup).toContain('Created');
  expect(markup).toContain('Status');
  expect(markup).toContain('Refresh');
  expect(markup).toContain('Configure Database');
  expect(markup).toContain('Create Database');
  expect(markup).toContain('Local Database');
  expect(markup).toContain('Cloud Database');
  expect(markup).toContain('Use Selected Database');
});
