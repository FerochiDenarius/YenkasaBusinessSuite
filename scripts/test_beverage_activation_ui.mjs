import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const beverageRoot = new URL('../../BeverageManufacturingOriginalIntegration/', import.meta.url).pathname;
const server = spawn('npm', ['run', 'preview', '--', '--host', '127.0.0.1', '--port', '4178', '--strictPort'], {
  cwd: beverageRoot, stdio: 'ignore',
});
let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try { ready = (await fetch('http://127.0.0.1:4178')).ok; } catch { /* preview is starting */ }
    if (ready) break;
    await delay(250);
  }
  assert(ready, 'Beverage preview server did not start');
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const scenario = new URLSearchParams(location.search);
    const setupComplete = scenario.has('configured-hq');
    const configured = !scenario.has('fresh');
    let activated = setupComplete;
    const deviceScope = scenario.has('branch') ? 'BRANCH' : 'HEADQUARTERS';
    window.__activationCalls = [];
    window.desktopBridge = { beverage: {
      setup: async (operation, payload) => {
        window.__activationCalls.push({ group: 'setup', operation, payload });
        if (operation === 'status') return {
          workspaceId: 'beverage-ui-test', industryId: 'BEVERAGE_WATER_MANUFACTURING',
          organisationConfigured: configured, activeBranchCount: Number(configured), ownerConfigured: configured,
          deviceActivated: activated, identityConfigured: true, subscriptionVerified: false,
          setupComplete, headquartersAccountAuthorized: activated,
          deviceRegistrationStatus: activated ? 'REGISTERED' : 'NOT_REGISTERED',
          organizationName: 'UI Test Bottling Company', deviceScope,
          deviceInformation: { hostname: 'TEST-MAC', installation_id: 'install-ui-test', operating_system: 'Darwin',
            operating_system_version: '15.0', architecture: 'x64', mac_address: '00:11:22:33:44:55',
            local_ip_address: '192.0.2.4', application_version: '0.1.15' },
        };
        if (operation === 'device') { activated = true; return { registrationStatus: 'REGISTERED' }; }
        return {};
      },
      auth: async (operation, payload) => {
        window.__activationCalls.push({ group: 'auth', operation, payload });
        if (operation === 'login') return { token: 'pending-login', userId: 'staff-1', companyId: '1',
          branchId: 'branch-1', branchName: 'Test Plant', role: 'CASHIER', activationRequired: true };
        if (operation === 'activation-status') return { installationId: 'install-ui-test', deviceInformation: {
          hostname: 'TEST-MAC', operating_system: 'Darwin', operating_system_version: '15.0', architecture: 'x64',
          mac_address: '00:11:22:33:44:55', local_ip_address: '192.0.2.4', application_version: '0.1.15',
        }, organizationName: 'UI Test Bottling Company', branchId: 'branch-1', branchName: 'Test Plant',
          registeredLocation: 'Test Plant', deviceScope: 'BRANCH', role: 'CASHIER', registered: false,
          revoked: false, accountAuthorized: false, dashboardAllowed: false };
        if (operation === 'activate-device') {
          if (payload.enrollmentToken !== 'test-enrollment-token') throw new Error('Invalid enrollment token');
          return { token: 'active-login', dashboardAllowed: true, registrationStatus: 'REGISTERED', branchId: 'branch-1' };
        }
        if (operation === 'introspect') return { branch_ids: ['branch-1'] };
        return { ok: true };
      },
      subscription: async (_operation, payload) => ({ valid: true, status: 'ACTIVE', expiresAt: null,
        planCode: 'TEST', branchId: payload.branchId || 'branch-1' }),
      catalog: async (operation, branchId) => {
        window.__activationCalls.push({ group: 'catalog', operation, branchId });
        if (['list-products', 'list-materials', 'list-movements'].includes(operation)) return [];
        throw new Error('Unexpected catalog operation');
      },
    } };
  });

  await page.goto('http://127.0.0.1:4178/');
  await page.waitForFunction(() => location.hash === '#/setup/owner');
  await page.evaluate(() => { location.hash = '/setup/device'; });
  await page.getByRole('heading', { name: 'Headquarters Device Activation' }).waitFor();
  assert.equal(await page.locator('#beverage-enrollment-token').count(), 1);
  assert.equal(await page.locator('select').count(), 0, 'Headquarters setup must not present a branch selector');
  await page.getByRole('button', { name: 'Review Finish Setup' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Review Finish Setup' }).isDisabled(), true,
    'Finish Setup must remain blocked before headquarters activation');
  await page.locator('#beverage-enrollment-token').fill('test-enrollment-token');
  await page.getByRole('button', { name: 'Save & Activate Device' }).click();
  await page.locator('p.activation-message').filter({ hasText: 'Headquarters device activation verified.' }).waitFor();
  await page.getByRole('button', { name: 'Review Finish Setup' }).waitFor({ state: 'visible' });
  assert.equal(await page.getByRole('button', { name: 'Review Finish Setup' }).isDisabled(), false,
    'Finish Setup must unlock only after verified headquarters activation');
  const hqCall = await page.evaluate(() => window.__activationCalls.find(call => call.group === 'setup' && call.operation === 'device'));
  assert.equal(hqCall.payload.deviceScope, 'HEADQUARTERS');
  assert.equal(hqCall.payload.branchId, '');
  assert.equal(hqCall.payload.enrollmentToken, 'test-enrollment-token');

  await page.goto('http://127.0.0.1:4178/?fresh=1&beverageLogin=staff');
  await page.waitForFunction(() => location.hash === '#/setup/profile');
  await page.goto('http://127.0.0.1:4178/?configured-hq=1');
  await page.getByRole('heading', { name: 'Headquarters Owner Login' }).waitFor();
  await page.goto('http://127.0.0.1:4178/?configured-hq=1&beverageLogin=staff');
  await page.getByRole('heading', { name: 'Manager / Employee Login' }).waitFor();
  assert.equal(await page.evaluate(() => window.__activationCalls.filter(call => call.group === 'auth').length), 0);
  await page.getByRole('button', { name: 'Owner Login', exact: true }).click();
  await page.getByRole('heading', { name: 'Headquarters Owner Login' }).waitFor();

  await page.goto('http://127.0.0.1:4178/?branch=1');
  await page.getByLabel('Username').fill('staff');
  await page.locator('input[autocomplete="current-password"]').fill('correct-password');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await page.getByText('Test Plant', { exact: true }).waitFor();
  assert.equal(await page.locator('#branch-enrollment-token').count(), 1);
  await page.getByRole('button', { name: 'Show enrollment token' }).click();
  assert.equal(await page.locator('#branch-enrollment-token').getAttribute('type'), 'text');
  await page.locator('#branch-enrollment-token').fill('invalid-enrollment-token');
  await page.getByRole('button', { name: 'Save & Activate Device' }).click();
  await page.getByRole('alert').getByText('Invalid enrollment token').waitFor();
  assert.equal(await page.locator('#branch-enrollment-token').count(), 1, 'failed activation must leave the user on the activation page');
  await page.locator('#branch-enrollment-token').fill('test-enrollment-token');
  await page.getByRole('button', { name: 'Save & Activate Device' }).click();
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await nav.waitFor();
  const calls = await page.evaluate(() => window.__activationCalls);
  const branchLogin = calls.find(call => call.group === 'auth' && call.operation === 'login');
  const branchActivation = calls.filter(call => call.group === 'auth' && call.operation === 'activate-device').at(-1);
  assert.equal(branchLogin.payload.branchId, '', 'login must not accept a user-selected branch');
  assert.equal(branchActivation.payload.token, 'pending-login');
  assert.equal(branchActivation.payload.enrollmentToken, 'test-enrollment-token');
  const content = page.locator('.operations-content');
  const destinations = [
    ['Dashboard', 'Dashboard'], ['Products', 'Products'], ['Raw Materials', 'Raw Materials'],
    ['Production', 'Production'], ['Quality Control', 'Quality Control'], ['Inventory', 'Inventory'],
    ['Purchasing', 'Purchasing'], ['Sales', 'Create Sales Invoice'], ['Cashier', 'Cashier'],
    ['Distribution', 'Distribution'], ['Customers', 'Customers'], ['Suppliers', 'Suppliers'],
    ['Expenses', 'Expenses'], ['Financials', 'Financial Management'], ['Reports', 'Reports'],
    ['Staff', 'Staff Management'], ['Settings', 'Settings'],
  ];
  assert.equal(await nav.getByRole('link').count(), destinations.length);
  for (const [destination, title] of destinations) {
    await nav.getByRole('link', { name: destination, exact: true }).click();
    await content.getByRole('heading', { name: title, exact: true }).waitFor();
  }

  await content.getByLabel('Theme').selectOption('dark');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  await content.getByLabel('Theme').selectOption('light');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  await nav.getByRole('link', { name: 'Staff' }).click();
  await content.getByRole('button', { name: 'Add Staff Member' }).click();
  await page.getByRole('dialog', { name: 'Add Staff Member' }).waitFor();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await nav.getByRole('link', { name: 'Reports' }).click();
  await content.getByRole('combobox', { name: /^Report/ }).selectOption('Inventory Summary');
  await content.getByRole('heading', { name: 'Inventory Summary · This week' }).waitFor();
  await nav.getByRole('link', { name: 'Sales', exact: true }).click();
  await content.getByRole('button', { name: 'Save & Send to Cashier' }).waitFor();
  assert(await content.getByRole('button', { name: 'Save & Send to Cashier' }).isDisabled());
  await content.getByRole('button', { name: 'Invoice History' }).click();
  await content.getByRole('heading', { name: 'Sales Invoices' }).waitFor();
  await nav.getByRole('link', { name: 'Cashier', exact: true }).click();
  await content.getByRole('button', { name: 'Complete Payment' }).waitFor();
  assert(await content.getByRole('button', { name: 'Complete Payment' }).isDisabled());
  await content.getByRole('tab', { name: 'Payment History' }).click();
  assert.equal(await content.getByText('EMP-001').count(), 0, 'demo staff must be absent from the authenticated workspace');
  assert.deepEqual(pageErrors, []);
  const catalogCalls = await page.evaluate(() => window.__activationCalls.filter(call => call.group === 'catalog'));
  assert(catalogCalls.length > 0 && catalogCalls.every(call => call.branchId === 'branch-1' && call.operation.startsWith('list-')));
  await page.getByRole('button', { name: 'Sign Out', exact: true }).click();
  await page.getByRole('heading', { name: 'Manager / Employee Login' }).waitFor();
  assert(await page.evaluate(() => window.__activationCalls.some(call => call.group === 'auth' &&
    call.operation === 'logout' && call.payload.token === 'active-login')));
  console.log('Beverage setup, owner/staff entry, activation, sign-out, and all 17 authenticated destinations passed.');
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
