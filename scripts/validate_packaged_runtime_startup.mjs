import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const executable = resolve(process.argv[2] ?? '');
if (!process.argv[2]) throw new Error('Supply a packaged YenkasaBusinessSuite executable.');
const profile = await mkdtemp(join(tmpdir(), 'yenkasa-packaged-runtime-'));
const port = await new Promise((done, reject) => {
  const server = createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const value = server.address().port;
    server.close(() => done(value));
  });
});
const child = spawn(executable, [`--remote-debugging-port=${port}`], {
  env: { ...process.env, YENKASA_CLEAN_INSTALL_DIR: profile }, stdio: ['ignore', 'ignore', 'ignore'],
});
let browser;
try {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      if (browser.contexts()[0]?.pages()[0]) break;
      await browser.close();
    } catch { /* Packaged Electron and its local API are still starting. */ }
    await new Promise(done => setTimeout(done, 500));
  }
  assert.ok(browser, 'Packaged Electron did not open');
  const launcher = browser.contexts()[0].pages()[0];
  await launcher.getByRole('radio', { name: /School Management/ }).click({ timeout: 60000 });
  await launcher.getByRole('button', { name: 'Continue', exact: true }).click();
  let page;
  for (let attempt = 0; attempt < 180; attempt++) {
    try {
      if (!browser.isConnected()) browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      page = browser.contexts()[0]?.pages().find(item => item.url().includes('configureIndustry=SCHOOL_MANAGEMENT'));
      if (page && await page.getByText('Welcome to School Management').count()) break;
    } catch { /* Workspace switching can replace the renderer. */ }
    await new Promise(done => setTimeout(done, 500));
  }
  assert.ok(page?.url().includes('configureIndustry=SCHOOL_MANAGEMENT'), 'Packaged School workspace did not open');
  const { base, workspace } = await page.evaluate(async () => ({
    base: window.desktopBridge.apiBaseUrl,
    workspace: await window.desktopBridge.workspace.current(),
  }));
  assert.equal(workspace.industryId, 'SCHOOL_MANAGEMENT');
  const response = await page.request.get(`${base}/health`);
  assert.equal(response.status(), 200);
  const health = await response.json();
  assert.equal(health.workspaceId, workspace.id);
  assert.equal(health.industryId, workspace.industryId);
  console.log(JSON.stringify({ result: 'PASS', packagedRuntime: true, industryId: workspace.industryId,
    authenticatedHealth: response.status(), profile }));
} finally {
  await browser?.close().catch(() => undefined);
  child.kill('SIGTERM');
}
