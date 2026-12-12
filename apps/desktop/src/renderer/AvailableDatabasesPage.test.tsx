import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { AvailableDatabasesPage } from './AvailableDatabasesPage';

it('renders the organization selection table and all three actions', () => {
  const markup = renderToStaticMarkup(<AvailableDatabasesPage onConfigureNew={() => undefined} onSelected={() => undefined} />);

  expect(markup).toContain('Available Databases');
  expect(markup).toContain('Organization');
  expect(markup).toContain('Database');
  expect(markup).toContain('Industry');
  expect(markup).toContain('Created');
  expect(markup).toContain('Status');
  expect(markup).toContain('Refresh');
  expect(markup).toContain('Configure New Database');
  expect(markup).toContain('Use Selected Database');
});
