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
  page.on('console', (message) => console.log(`[browser:${message.type()}] ${message.text()}`));
  page.on('pageerror', (error) => console.log(`[browser:error] ${error.message}`));
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'Choose Your Business Application' }).waitFor({ timeout: 10000 });
  await page.screenshot({ path: resolve(reportDir, 'industry-launcher.png'), fullPage: true });

  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('heading', { name: 'Database Configuration' }).waitFor();
  await page.screenshot({ path: resolve(reportDir, 'database-configuration.png'), fullPage: true });
  await page.getByRole('button', { name: 'Continue to School Setup' }).click();
  await page.getByRole('heading', { name: 'School Setup' }).waitFor();
  await page.getByRole('heading', { name: 'School Profile' }).waitFor();
  const schoolNavigation = await page.locator('.school-app-sidebar nav button').allTextContents();
  const expectedNavigation = ['Dashboard', 'Students', 'Admissions', 'Teachers & Staff', 'School Fees', 'Attendance', 'Examinations', 'Timetable', 'Reports', 'School Setup', 'User Management', 'Settings', 'Feedback & Support'];
  if (expectedNavigation.some((label) => !schoolNavigation.some((item) => item.includes(label)))) throw new Error(`School navigation is incomplete: ${schoolNavigation.join(' | ')}`);
  if (schoolNavigation.some((item) => /manufacturing|headquarters|branch/i.test(item))) throw new Error('Generic or manufacturing navigation leaked into School Management.');
  if (await page.getByRole('tab').count() !== 6) throw new Error('School Setup must keep all six steps inside the setup page.');
  await page.screenshot({ path: resolve(reportDir, 'school-profile-empty.png'), fullPage: true });

  await page.getByLabel('School Name').fill('Phase One Validation Academy');
  await page.getByLabel('School Type').selectOption('BASIC_SCHOOL');
  await page.getByLabel('Primary', { exact: true }).check();
  await page.getByLabel('Country').selectOption('Ghana');
  await page.getByLabel('Region').selectOption('Greater Accra');
  await page.getByLabel('School Address').fill('Test address, Accra');
  await page.getByRole('button', { name: 'Save School Profile' }).click();
  await page.getByText('School profile saved locally to SQLite.').waitFor();
  await page.screenshot({ path: resolve(reportDir, 'school-profile-saved.png'), fullPage: true });

  const response = await page.request.get('http://127.0.0.1:8767/api/school/setup', { headers: { 'X-Role': 'HQ_ADMIN' } });
  if (!response.ok()) throw new Error(`Profile reload failed with HTTP ${response.status()}`);
  const data = await response.json();
  if (data.profile?.schoolName !== 'Phase One Validation Academy') throw new Error('Saved school name was not returned from SQLite.');
  if (data.progress?.[0]?.status !== 'COMPLETED') throw new Error('School Profile progress was not persisted.');
  console.log(JSON.stringify({ result: 'PASS', savedSchoolName: data.profile.schoolName, profileProgress: data.progress[0].status, screenshots: reportDir }));
} finally {
  await browser.close();
}
