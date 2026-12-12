import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const beverageRoot = new URL('../../BeverageManufacturing/', import.meta.url).pathname;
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
  await page.addInitScript(() => {
    let activated = false;
    window.__activationCalls = [];
    window.desktopBridge = { beverage: {
      setup: async (operation, payload) => {
        window.__activationCalls.push({ group: 'setup', operation, payload });
        if (operation === 'status') return {
          workspaceId: 'beverage-ui-test', industryId: 'BEVERAGE_WATER_MANUFACTURING',
          organisationConfigured: true, activeBranchCount: 1, ownerConfigured: true,
          deviceActivated: activated, identityConfigured: true, subscriptionVerified: false,
          setupComplete: false, headquartersAccountAuthorized: activated,
          deviceRegistrationStatus: activated ? 'REGISTERED' : 'NOT_REGISTERED',
          organizationName: 'UI Test Bottling Company', deviceScope: 'HEADQUARTERS',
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
      catalog: async () => [],
    } };
  });

  await page.goto('http://127.0.0.1:4178/#/setup/device');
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

  await page.goto('http://127.0.0.1:4178/#/login/branch');
  await page.getByLabel('Username').fill('staff');
  await page.getByLabel('Password').fill('correct-password');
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
  const calls = await page.evaluate(() => window.__activationCalls);
  const branchLogin = calls.find(call => call.group === 'auth' && call.operation === 'login');
  const branchActivation = calls.filter(call => call.group === 'auth' && call.operation === 'activate-device').at(-1);
  assert.equal(branchLogin.payload.branchId, '', 'login must not accept a user-selected branch');
  assert.equal(branchActivation.payload.token, 'pending-login');
  assert.equal(branchActivation.payload.enrollmentToken, 'test-enrollment-token');
  console.log('Beverage HQ and branch enrollment fields rendered; both activation requests used the IPC bridge.');
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
