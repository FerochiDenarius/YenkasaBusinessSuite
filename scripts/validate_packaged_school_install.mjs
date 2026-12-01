import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const output = resolve('Validation Reports/School Management/Phase 2/screenshots');
await mkdir(output, { recursive: true });
const browser = await chromium.connectOverCDP('http://127.0.0.1:9223');
try {
  const page = browser.contexts()[0].pages()[0];
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.getByRole('heading', { name: 'Choose Your Business Application' }).waitFor({ timeout: 30000 });
  await page.screenshot({ path: resolve(output, 'electron-dmg-01-welcome.png'), fullPage: true });
  await page.getByRole('radio', { name: /School Management/ }).click();
  const downloadButton = page.getByRole('button', { name: 'Download & Install' });
  await downloadButton.waitFor({ timeout: 45000 });
  await downloadButton.waitFor({ state: 'visible' });
  if (!(await downloadButton.isEnabled())) throw new Error('School Management download is unavailable; inspect release registry status.');
  await downloadButton.click();
  await page.getByRole('heading', { name: 'Download Progress' }).waitFor({ timeout: 30000 });
  await page.getByText('Download complete. The package is ready for verification and installation.').waitFor({ timeout: 120000 });
  await page.screenshot({ path: resolve(output, 'electron-dmg-02-package-downloaded.png'), fullPage: true });
  await page.getByRole('button', { name: 'Next: Install Package' }).click();
  await page.getByRole('heading', { name: 'Install School Management' }).waitFor({ timeout: 30000 });
  const next = page.getByRole('button', { name: 'Next: Configure System' });
  await next.waitFor({ state: 'visible', timeout: 120000 });
  await next.waitFor({ state: 'visible' });
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll('button')].find((item) => item.textContent?.includes('Next: Configure System'));
    return Boolean(button && !button.disabled);
  }, null, { timeout: 120000 });
  await page.screenshot({ path: resolve(output, 'electron-dmg-03-package-installed.png'), fullPage: true });
  await next.click();
  await page.getByRole('heading', { name: 'Database Configuration' }).waitFor({ timeout: 30000 });
  await page.screenshot({ path: resolve(output, 'electron-dmg-04-database-configuration.png'), fullPage: true });
  await page.getByRole('button', { name: 'Continue to School Setup' }).click();
  await page.getByRole('heading', { name: 'School Profile' }).waitFor({ timeout: 30000 });
  await page.screenshot({ path: resolve(output, 'electron-dmg-05-school-setup-launched.png'), fullPage: true });
  const apiBase = await page.evaluate(() => window.desktopBridge?.apiBaseUrl);
  const setupResponse = await page.request.get(`${apiBase}/api/school/setup`, { headers: { 'X-Role': 'HQ_ADMIN' } });
  if (!setupResponse.ok()) throw new Error(`Packaged FastAPI school setup read failed: HTTP ${setupResponse.status()}`);
  const setup = await setupResponse.json();
  if (setup.profile) throw new Error('The isolated clean install unexpectedly contains an existing school profile.');
  if (pageErrors.length) throw new Error(`Renderer errors: ${pageErrors.join(' | ')}`);
  console.log(JSON.stringify({ result: 'PASS', build: 'packaged macOS x64 DMG', apiBase, packageDownload: 'completed', verificationAndInstallation: 'completed', localBackend: 'FastAPI packaged and responding', redirectedTo: 'School Management / School Profile', cleanSchoolProfile: setup.profile === null, screenshots: output }));
} finally {
  await browser.close();
}
