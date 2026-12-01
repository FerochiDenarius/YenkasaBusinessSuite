import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const output = resolve('Validation Reports/School Management/Phase 2/screenshots');
await mkdir(output, { recursive: true });
const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
try {
  const page = browser.contexts()[0].pages()[0];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.getByRole('heading', { name: 'Choose Your Business Application' }).waitFor({ timeout: 15000 });
  await page.screenshot({ path: resolve(output, 'electron-01-welcome.png'), fullPage: true });
  await page.getByRole('radio', { name: /School Management/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('heading', { name: 'Database Configuration' }).waitFor();
  await page.screenshot({ path: resolve(output, 'electron-02-database-configuration.png'), fullPage: true });
  await page.getByRole('button', { name: 'Continue to School Setup' }).click();
  await page.getByRole('heading', { name: 'School Profile' }).waitFor();
  if (await page.getByRole('tab').count() !== 6) throw new Error('Expected all six setup steps inside the wizard.');
  await page.screenshot({ path: resolve(output, 'electron-03-school-profile-empty.png'), fullPage: true });

  await page.getByLabel('School Name').fill('Electron Audit Academy');
  await page.getByLabel('School Type').selectOption('BASIC_SCHOOL');
  await page.getByLabel('Primary', { exact: true }).check();
  await page.getByLabel('Country').selectOption('Ghana');
  await page.getByLabel('Region').selectOption('Greater Accra');
  await page.getByLabel('School Address').fill('Synthetic validation address, Accra');
  await page.getByRole('button', { name: 'Save & Continue' }).click();
  await page.getByText('Academic Year', { exact: true }).first().waitFor();
  await page.getByLabel('Academic Year Name').fill('2026/2027');
  await page.getByLabel('Start Date').nth(0).fill('2026-09-01');
  await page.getByLabel('End Date').nth(0).fill('2027-07-31');
  await page.getByLabel('Set as Active Academic Year').check();
  await page.getByRole('button', { name: 'Add Period' }).last().click();
  await page.getByLabel('Period Name').fill('Term 1');
  await page.getByLabel('Start Date').nth(1).fill('2026-09-01');
  await page.getByLabel('End Date').nth(1).fill('2027-07-31');
  await page.getByLabel('Current').check();
  await page.getByRole('button', { name: 'Add Academic Year' }).click();
  await page.getByText('Academic year and periods saved to SQLite. Active year and period are set.').waitFor();
  await page.screenshot({ path: resolve(output, 'electron-04-academic-year-saved.png'), fullPage: true });
  await page.getByRole('button', { name: 'Next: Classes & Streams' }).click();
  await page.getByRole('heading', { name: 'Classes & Streams' }).waitFor();
  await page.screenshot({ path: resolve(output, 'electron-05-classes-streams.png'), fullPage: true });

  const api = await page.request.get('http://127.0.0.1:8765/api/school/setup', { headers: { 'X-Role': 'HQ_ADMIN' } });
  if (!api.ok()) throw new Error(`Profile API retrieval failed: HTTP ${api.status()}`);
  const savedSetup = await api.json();
  if (savedSetup.profile?.schoolName !== 'Electron Audit Academy') throw new Error('School Profile did not persist through the actual Electron UI.');
  const academic = await page.request.get('http://127.0.0.1:8765/api/school/academic-years', { headers: { 'X-Role': 'HQ_ADMIN' } });
  if (!academic.ok()) throw new Error(`Academic year API retrieval failed: HTTP ${academic.status()}`);
  const savedYears = await academic.json();
  if (savedYears.academicYears?.[0]?.name !== '2026/2027' || !savedYears.canComplete) throw new Error('Academic year/period data did not persist through the actual Electron UI.');
  if (errors.length) throw new Error(`Renderer errors: ${errors.join(' | ')}`);
  console.log(JSON.stringify({ result: 'PASS', mode: 'actual Electron via CDP', school: savedSetup.profile.schoolName, schoolProfileProgress: savedSetup.progress[0].status, academicYear: savedYears.academicYears[0].name, period: savedYears.academicYears[0].periods[0].name, nextStep: 'Classes & Streams', screenshots: output }));
} finally {
  await browser.close();
}
