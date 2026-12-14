import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as tar from 'tar';
const root = await mkdtemp(join(tmpdir(), 'beverage-package-'));
const coreVersion = JSON.parse(await readFile('apps/desktop/package.json', 'utf8')).version;
try {
  const frontend = join(root, 'frontend');
  await mkdir(frontend);
  await writeFile(join(frontend, 'index.html'), '<script type="module" src="./main.js"></script>');
  await writeFile(join(frontend, 'main.js'), 'console.log("fixture")');
  const runtime = join(root, 'runtime');
  await writeFile(runtime, 'non-executable test fixture');
  for (const [platform, architecture] of [['win32','x64'],['darwin','x64'],['darwin','arm64']]) {
    const output = join(root, platform+'-'+architecture);
    execFileSync(process.execPath, ['scripts/build_industry_package.mjs','BEVERAGE_WATER_MANUFACTURING',output,frontend,runtime,platform,architecture], {stdio:'inherit'});
    const archive = join(output, 'drinks-manufacturing-'+coreVersion+'-'+platform+'-'+architecture+'.tar.gz');
    const descriptor = JSON.parse(await readFile(join(output,'drinks-manufacturing-'+platform+'-'+architecture+'.backend.json'),'utf8'));
    const extracted = join(output,'extracted');
    await mkdir(extracted);
    await tar.x({file:archive,cwd:extracted});
    const pkg = join(extracted,'drinks-manufacturing');
    const metadata = JSON.parse(await readFile(join(pkg,'industry-package.json'),'utf8'));
    assert.equal(metadata.version,coreVersion);
    assert.equal(metadata.industryId,'BEVERAGE_WATER_MANUFACTURING');
    assert.equal(descriptor.platform,platform);
    assert.equal(descriptor.architecture,architecture);
    assert.equal(descriptor.entryPoint,platform==='win32'?'backend/runtime.exe':'backend/runtime');
    assert.equal(descriptor.sha256,createHash('sha256').update(await readFile(join(pkg,descriptor.entryPoint))).digest('hex'));
    assert.equal(await readFile(join(pkg,'main.js'),'utf8'),'console.log("fixture")');
    if (process.platform !== 'win32') assert.ok((await stat(join(pkg,descriptor.entryPoint))).mode & 0o100);
  }
  console.log('All three Beverage package layout fixtures passed');
} finally { await rm(root,{recursive:true,force:true}); }
