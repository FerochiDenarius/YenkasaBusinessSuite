import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
const output = 'Validation Reports/School Management/Phase 2';
await mkdir(`${output}/screenshots`, { recursive: true });
let browser = await chromium.connectOverCDP('http://127.0.0.1:9225');
let page = browser.contexts()[0].pages()[0];
await page.getByRole('heading', { name: 'Choose Your Business Application' }).waitFor();
await page.getByRole('radio', { name: /School Management/ }).click();
await page.getByRole('button', { name: 'Continue', exact: true }).click();
const action = page.getByRole('button', { name: 'Open separate School workspace' });
await action.waitFor();
await page.screenshot({ path: `${output}/screenshots/workspace-conflict-action.png`, fullPage: true });
await action.click();
await new Promise(resolve => browser.once('disconnected', resolve));
for (let attempt = 0; attempt < 40; attempt++) {
  try { browser = await chromium.connectOverCDP('http://127.0.0.1:9225'); break; }
  catch { await new Promise(resolve => setTimeout(resolve, 500)); }
}
page = browser.contexts()[0].pages()[0];
await page.getByRole('heading', { name: 'Choose Your Business Application' }).waitFor({ timeout: 30000 });
await page.getByRole('radio', { name: /School Management/ }).click();
await page.getByRole('button', { name: 'Continue', exact: true }).click();
await page.getByRole('heading', { name: 'Database Configuration' }).waitFor();
await page.screenshot({ path: `${output}/screenshots/workspace-school-database-config.png`, fullPage: true });
await page.getByRole('button', { name: 'Continue to School Setup' }).click();
await page.getByRole('heading', { name: 'School Profile', exact: true }).waitFor();
await page.screenshot({ path: `${output}/screenshots/workspace-school-profile.png`, fullPage: true });
const evidence = execFileSync('python3', ['-c', `
import sqlite3,json
from pathlib import Path
p=Path('/tmp/ybs-workspace-fix-regression')
def rows(path):
 c=sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)
 return c.execute('select registered_name,industry_profile from companies').fetchall()
original=rows(p/'data/yenkasa-local.db')
school=rows(p/'organizations/SCHOOL_MANAGEMENT/data/yenkasa-local.db')
assert original==[('Synthetic Block Factory','BLOCK_FACTORY_MANUFACTURING')],original
assert school==[('School profile pending','SCHOOL_MANAGEMENT')],school
print(json.dumps({'original':original,'school':school}))
`], { encoding: 'utf8' }).trim();
const result = { result: 'PASS', workflow: 'Existing Block Factory -> separate School workspace -> database configuration -> School Profile', databaseEvidence: JSON.parse(evidence), cloudSync: 'NOT TESTED', timestamp: new Date().toISOString() };
await writeFile(`${output}/workspace-conflict-validation.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
await browser.close();
