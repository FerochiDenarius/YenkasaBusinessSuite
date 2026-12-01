import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
const executable = process.argv[2];
if (!executable) throw new Error('Supply the installed application executable.');
const fresh = process.argv.includes('--fresh');
const root = await mkdtemp(join(tmpdir(), 'yenkasa-workspaces-e2e-'));
const output = resolve('Validation Reports/Workspaces');
await mkdir(output, { recursive: true });
const prefix = fresh ? 'fresh' : 'legacy';
const evidence = { profile: root, executable, mode: prefix, tests: [], screenshots: [], startedAt: new Date().toISOString() };
if (!fresh) execFileSync('python3', ['-c', `
import sqlite3,shutil,json,sys
from pathlib import Path
source=Path('/tmp/ybs-workspace-fix-regression'); target=Path(sys.argv[1]); (target/'data').mkdir()
a=sqlite3.connect((source/'data/yenkasa-local.db').as_uri()+'?mode=ro',uri=True)
assert a.execute('select registered_name from companies').fetchall()==[('Synthetic Block Factory',)]
b=sqlite3.connect(target/'data/yenkasa-local.db'); a.backup(b); b.close(); a.close()
shutil.copytree(source/'industry-packages',target/'industry-packages')
p=target/'industry-packages/installed.json'; rows=json.loads(p.read_text())
for row in rows: row['entryPoint']=row['entryPoint'].replace(str(source),str(target))
p.write_text(json.dumps(rows))
`, root]);
let logs = '';
const port = fresh ? 9232 : 9231;
const child = spawn(executable, [`--remote-debugging-port=${port}`], { env: { ...process.env, YENKASA_CLEAN_INSTALL_DIR: root }, stdio: ['ignore', 'pipe', 'pipe'] });
child.stdout.on('data', data => { logs += data; }); child.stderr.on('data', data => { logs += data; });
let browser, page;
async function connect() {
  for (let i=0; i<100; i++) {
    try {
      browser=await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      page=browser.contexts()[0].pages()[0];
      if (page) { await page.waitForLoadState('domcontentloaded'); return; }
    } catch { /* Application may be restarting. */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error('Packaged application did not become ready. ' + logs.slice(-2000));
}
async function screenshot(name) { const file=join(output, `${prefix}-${name}.png`); await page.screenshot({path:file,fullPage:true}); evidence.screenshots.push(file); }
async function openLauncher() {
  if (process.platform === 'darwin') {
    const pid = Number(execFileSync('lsof',['-t',`-iTCP:${port}`,'-sTCP:LISTEN'],{encoding:'utf8'}).trim());
    assert.ok(Number.isInteger(pid) && pid > 0);
    execFileSync('osascript',['-e',`tell application "System Events" to tell (first application process whose unix id is ${pid})`,'-e','set frontmost to true','-e','click menu item "Choose industry…" of menu "Workspaces" of menu bar item "Workspaces" of menu bar 1','-e','end tell']);
  } else await page.keyboard.press('Control+Shift+i');
}
async function choose(name, restart=true) {
  await page.getByRole('heading', {name:'Choose Your Business Application'}).waitFor({timeout:30000});
  await page.getByRole('radio',{name:new RegExp(name)}).click();
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => !b.disabled && ['Continue','Download & Install'].includes(b.textContent.trim())),null,{timeout:60000});
  const download=page.getByRole('button',{name:'Download & Install',exact:true});
  const needsDownload = await download.count() > 0;
  if (needsDownload) {
    await download.click();
    await page.getByText('Download complete. The package is ready for verification and installation.').waitFor({timeout:120000});
    await screenshot(`${name.replaceAll(' ','-')}-downloaded`);
    await page.getByRole('button',{name:'Next: Install Package'}).click();
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b=>b.textContent.includes('Next: Configure System')&&!b.disabled),null,{timeout:120000});
    await screenshot(`${name.replaceAll(' ','-')}-installed`);
  }
  const disconnected = restart ? new Promise(resolve=>browser.once('disconnected',resolve)) : null;
  await page.getByRole('button',{name:needsDownload ? 'Next: Configure System' : 'Continue',exact:true}).click();
  if (disconnected) { await Promise.race([disconnected,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Workspace did not restart')),30000))]); await connect(); }
}
try {
  await connect(); await screenshot('welcome');
  await page.evaluate(()=>sessionStorage.setItem('workspace-isolation-sentinel','original'));
  await choose('School Management');
  await page.getByRole('heading',{name:'Database Configuration'}).waitFor({timeout:30000});
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('workspace-isolation-sentinel')),null);
  await screenshot('school-database');
  const schoolContext=await page.evaluate(()=>window.desktopBridge.workspace.current());
  assert.equal(schoolContext.industryId,'SCHOOL_MANAGEMENT');
  const schoolBase=await page.evaluate(()=>window.desktopBridge.apiBaseUrl);
  assert.equal((await (await page.request.get(`${schoolBase}/health`)).json()).workspaceId,schoolContext.id);
  await page.getByRole('button',{name:'Continue to School Setup'}).click();
  await page.getByRole('heading',{name:'School Profile',exact:true}).waitFor();
  await page.getByLabel('School Name').fill('Workspace Test Academy');
  await page.getByLabel('School Type').selectOption('BASIC_SCHOOL');
  await page.getByLabel('Primary',{exact:true}).check();
  await page.getByLabel('Country').selectOption('Ghana');
  await page.getByLabel('Region').selectOption('Greater Accra');
  await page.getByLabel('School Address').fill('Synthetic workspace validation address');
  await page.getByRole('button',{name:'Save & Continue'}).click();
  await page.getByText('Academic Year',{exact:true}).first().waitFor();
  await screenshot('school-saved');
  evidence.tests.push({name:'School workspace creation, session isolation and UI persistence',status:'PASS'});
  await openLauncher();
  await choose('Block Factory Manufacturing');
  await page.getByRole('heading',{name:'Database Configuration'}).waitFor({timeout:30000});
  const blockContext=await page.evaluate(()=>window.desktopBridge.workspace.current());
  assert.equal(blockContext.industryId,'BLOCK_FACTORY_MANUFACTURING'); assert.notEqual(blockContext.id,schoolContext.id);
  const blockBase=await page.evaluate(()=>window.desktopBridge.apiBaseUrl);
  const denied=await page.request.put(`${blockBase}/api/industry/selection`,{headers:{'X-Role':'HQ_ADMIN'},data:{industryProfile:'SCHOOL_MANAGEMENT'}});
  assert.equal(denied.status(),409);
  await screenshot('block-workspace');
  await openLauncher();
  await choose('School Management');
  await page.getByRole('heading',{name:'School Setup',exact:true}).waitFor({timeout:30000});
  const saved=await (await page.request.get(`${await page.evaluate(()=>window.desktopBridge.apiBaseUrl)}/api/school/setup`,{headers:{'X-Role':'HQ_ADMIN'}})).json();
  assert.equal(saved.profile.schoolName,'Workspace Test Academy');
  assert.equal((await page.evaluate(()=>window.desktopBridge.workspace.current())).id,schoolContext.id);
  assert.equal((await page.evaluate(()=>window.desktopBridge.workspace.list())).length,2);
  await screenshot('school-reopened');
  evidence.tests.push({name:'Switch both industries, reject cross-industry writes, reopen same school without duplicates',status:'PASS'});
  evidence.database=JSON.parse(execFileSync('python3',['-c',`
import json,sqlite3,sys
from pathlib import Path
r=Path(sys.argv[1]); registry=json.loads((r/'workspaces.json').read_text()); result=[]
for w in registry['workspaces']:
 p=(r/w['directory']/'data/yenkasa-local.db').resolve()
 c=sqlite3.connect(p.as_uri()+'?mode=ro',uri=True)
 rows=c.execute('select registered_name,industry_profile from companies').fetchall()
 assert {row[1] for row in rows}=={w['industryId']}
 if w.get('backupPath'):
  b=sqlite3.connect(Path(w['backupPath']).as_uri()+'?mode=ro',uri=True)
  assert b.execute('pragma integrity_check').fetchone()[0]=='ok'
  assert b.execute('select registered_name from companies').fetchone()[0]=='Synthetic Block Factory'
  assert rows[0][0]=='Synthetic Block Factory'
 result.append({'workspaceId':w['id'],'industry':w['industryId'],'companies':rows,'backupVerified':bool(w.get('backupPath'))})
print(json.dumps(result))
`,root],{encoding:'utf8'}));
  evidence.tests.push({name:'SQLite identity isolation and legacy backup/data preservation',status:'PASS'});
} catch(error) { evidence.tests.push({name:'Packaged workspace workflow',status:'FAIL',error:String(error)}); if(page) await screenshot('failure').catch(()=>{}); process.exitCode=1; }
finally { await writeFile(join(output,`${prefix}-results.json`),JSON.stringify(evidence,null,2)); await writeFile(join(output,`${prefix}-application.log`),logs); console.log(JSON.stringify(evidence)); if(browser) await browser.close(); child.unref(); }
process.exit(process.exitCode ?? 0);
