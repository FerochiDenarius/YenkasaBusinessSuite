import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const reportDir = resolve('Validation Reports/School Management/Phase 1/screenshots');
await mkdir(reportDir, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
try {
  const context = await browser.newContext({ viewport: { width: 1680, height: 1000 }, deviceScaleFactor: 1 });
  await context.route('http://127.0.0.1:8765/**', (route) => route.continue({ url: route.request().url().replace(':8765', ':8767') }));
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => { pageErrors.push(error.message); console.log(`[pageerror] ${error.message}`); });
  page.on('console', (message) => { if (message.type() === 'error') console.log(`[console] ${message.text()}`); });
  page.on('requestfailed', (request) => console.log(`[request-failed] ${request.url()} ${request.failure()?.errorText ?? ''}`));
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  if (await page.getByRole('heading', { name: 'Choose Your Business Application' }).count()) {
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('heading', { name: 'Database Configuration' }).waitFor();
    await page.getByRole('button', { name: 'Continue to School Setup' }).click();
    await page.getByRole('heading', { name: 'School Setup' }).waitFor();
  }
  if (!(await page.getByRole('heading', { name: 'School Profile' }).count()) && !(await page.getByRole('heading', { name: 'Academic Year' }).count())) {
    const setupNav = page.getByRole('button', { name: 'School Setup', exact: true });
    if (!(await setupNav.count())) {
      await page.screenshot({ path: resolve(reportDir, 'academic-setup-navigation-debug.png'), fullPage: true });
      throw new Error(`School setup navigation unavailable. Current screen: ${(await page.locator('body').innerText()).slice(0, 1200)}`);
    }
    await setupNav.click();
  }
  if (await page.getByRole('heading', { name: 'School Profile' }).count()) {
    await page.getByLabel('School Name').fill('Academic Validation School');
    await page.getByLabel('School Type').selectOption('BASIC_SCHOOL');
    await page.getByLabel('Primary', { exact: true }).check();
    await page.getByLabel('Country').selectOption('Ghana');
    await page.getByLabel('Region').selectOption('Greater Accra');
    await page.getByLabel('School Address').fill('Accra');
    await page.getByRole('button', { name: /Save & Continue/ }).click();
  }
  const academicTab = page.getByRole('tab', { name: /Academic Year & Terms/ });
  await academicTab.waitFor();
  if (await academicTab.getAttribute('aria-selected') !== 'true') await academicTab.click();
  await page.getByRole('heading', { name: 'Academic Year', exact: true }).waitFor();

  await page.getByRole('button', { name: 'Edit 2032/2033 Browser Validation' }).click();
  await page.getByLabel('Semesters', { exact: true }).check();
  await page.getByRole('button', { name: 'Save Changes' }).click();
  const savedMessage = page.getByText('Academic year and periods saved to SQLite. Active year and period are set.');
  if (!(await savedMessage.waitFor({ timeout: 4000 }).then(() => true).catch(() => false))) {
    throw new Error(`Academic year save did not report success. Current screen: ${(await page.locator('body').innerText()).slice(-1600)}`);
  }
  await page.screenshot({ path: resolve(reportDir, 'academic-year-terms-saved.png'), fullPage: true });

  const headers = { 'X-Role': 'HQ_ADMIN' };
  const getSaved = async () => {
    const response = await page.request.get('http://127.0.0.1:8767/api/school/academic-years', { headers });
    if (!response.ok()) throw new Error(`Academic year reload failed with HTTP ${response.status()}`);
    return response.json();
  };
  const saved = await getSaved();
  const year = saved.academicYears.find((item) => item.name === '2032/2033 Browser Validation');
  if (!year || year.periods.length !== 2 || year.periodType !== 'SEMESTERS' || !saved.canComplete) throw new Error('Saved academic year, periods, or active state did not persist in SQLite.');
  if (year.periods.filter((period) => period.isCurrent).length !== 1) throw new Error('Expected exactly one current period.');

  const invalid = await page.request.post('http://127.0.0.1:8767/api/school/academic-years', {
    headers: { ...headers, 'Content-Type': 'application/json' },
    data: {
      name: '2034/2035 Overlap Validation', startDate: '2034-09-01', endDate: '2035-07-31', periodType: 'TERMS', isActive: false,
      periods: [
        { name: 'Term A', startDate: '2034-09-01', endDate: '2035-02-01', isCurrent: false },
        { name: 'Term B', startDate: '2035-01-31', endDate: '2035-07-31', isCurrent: false },
      ],
    },
  });
  if (invalid.status() !== 422) throw new Error(`Overlapping periods should be rejected (received HTTP ${invalid.status()}).`);
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'School Setup', exact: true }).click();
  const reloadedAcademicTab = page.getByRole('tab', { name: /Academic Year & Terms/ });
  await reloadedAcademicTab.waitFor();
  if (await reloadedAcademicTab.getAttribute('aria-selected') !== 'true') await reloadedAcademicTab.click();
  await page.getByRole('heading', { name: 'Academic Year', exact: true }).waitFor();
  await page.getByText('2032/2033 Browser Validation').waitFor();
  if (pageErrors.length) throw new Error(`Frontend errors: ${pageErrors.join('; ')}`);
  console.log(JSON.stringify({ result: 'PASS', academicYearId: year.id, periodCount: year.periods.length, activePeriodCount: year.periods.filter((period) => period.isCurrent).length, overlapValidationStatus: invalid.status(), sqliteReload: 'PASS', screenshots: reportDir }));
} finally {
  await browser.close();
}
