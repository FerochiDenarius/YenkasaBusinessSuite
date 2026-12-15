import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(new URL('../apps/desktop/package.json', import.meta.url));
const { build } = require('esbuild');
const compiled = await build({
  entryPoints: [resolve(root, 'apps/desktop/src/i18n/dom-language.ts')],
  bundle: true, write: false, platform: 'browser', format: 'iife', globalName: 'LanguageFixture',
});
const directory = await mkdtemp(join(tmpdir(), 'yenkasa-language-test-'));
let app;
try {
  const entry = join(directory, 'main.cjs');
  await writeFile(entry, 'const {app,BrowserWindow}=require("electron"); app.whenReady().then(()=>{const w=new BrowserWindow({show:false,webPreferences:{contextIsolation:true,sandbox:true,nodeIntegration:false}});w.loadFile(require("node:path").join(__dirname,"index.html"));});');
  await writeFile(join(directory, 'index.html'), `<!doctype html><html><head><title>Language fixture</title></head><body>
    <main><header><button id="theme" aria-label="Switch to dark theme">Dark mode</button></header>
    <h1>Settings</h1><button id="save">Save and Continue</button>
    <p id="company" data-yenkasa-no-translate>Water</p>
    <table><tbody><tr><td id="product" title="Cement">Cement</td></tr></tbody></table>
    <select id="branch"><option>Headquarters</option><option>Water</option></select>
    <select id="catalog"><option value="sku-1">Cement</option></select>
    <select id="static"><option value="active" data-yenkasa-translate-option>Active</option></select>
    <input id="input" value="Water" placeholder="Company Name">
    </main></body></html>`);
  app = await electron.launch({ args: [entry], executablePath: require('electron') });
  const page = await app.firstWindow();
  await page.addScriptTag({ content: compiled.outputFiles[0].text });
  await page.evaluate(() => {
    window.changeLanguage = window.LanguageFixture.installDomLanguage('en', async next => {
      if (window.rejectSave) throw new Error('fixture failure');
      window.changeLanguage(next);
    });
  });
  await page.waitForSelector('.yenkasa-language-button');
  assert.equal(await page.locator('#branch option').first().getAttribute('value'), null);
  assert.equal(await page.locator('#branch').inputValue(), 'Headquarters');
  await page.locator('.yenkasa-language-button').click();
  await page.locator('[data-language="fr"]').click();
  await page.waitForFunction(() => document.documentElement.lang === 'fr');
  assert.equal(await page.locator('h1').textContent(), 'Paramètres');
  assert.equal(await page.locator('#save').textContent(), 'Enregistrer et continuer');
  assert.equal(await page.locator('#theme').evaluate(el => el.nextElementSibling.className), 'yenkasa-language-control');
  assert.equal(await page.locator('#company').textContent(), 'Water');
  assert.equal(await page.locator('#product').textContent(), 'Cement');
  assert.equal(await page.locator('#product').getAttribute('title'), 'Cement');
  assert.equal(await page.locator('#branch').inputValue(), 'Headquarters');
  assert.equal(await page.locator('#branch option').first().getAttribute('value'), null);
  assert.equal(await page.locator('#catalog option').textContent(), 'Cement');
  assert.equal(await page.locator('#static option').textContent(), 'Actif');
  assert.equal(await page.locator('#static').inputValue(), 'active');
  assert.equal(await page.locator('#input').inputValue(), 'Water');
  await page.evaluate(() => { window.rejectSave = true; });
  await page.locator('.yenkasa-language-button').click();
  await page.locator('[data-language="en"]').click();
  await page.waitForFunction(() => document.querySelector('.yenkasa-language-menu [role="status"]').textContent.includes('Impossible'));
  assert.equal(await page.locator('.yenkasa-language-menu button').count(), 2);
  await page.evaluate(() => { window.rejectSave = false; });
  await page.locator('[data-language="en"]').click();
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  assert.equal(await page.locator('h1').textContent(), 'Settings');
  assert.equal(await page.locator('#static option').textContent(), 'Active');
  assert.equal(await page.locator('#branch').inputValue(), 'Headquarters');
  console.log('PASS: language switching, selector placement, protected data, stable dropdown values, save failure and retry.');
} finally {
  if (app) await app.close();
  await rm(directory, { recursive: true, force: true });
}
