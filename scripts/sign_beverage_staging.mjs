import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { readFile, writeFile, mkdtemp, rm, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as tar from 'tar';
import assert from 'node:assert/strict';
const trusted = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAnj1cc6tc89f0hRj8HV7gw5Yj24dezgBzWCmjknDUclE=\n-----END PUBLIC KEY-----\n';
const canonical = v => Array.isArray(v) ? '['+v.map(canonical).join(',')+']' : v && typeof v==='object' ? '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}' : JSON.stringify(v);
const hash = b => createHash('sha256').update(b).digest('hex');
const [dir, runId] = process.argv.slice(2);
assert.match(runId, /^\d+$/);
const assets = [];
let minimumCoreVersion;
for (const [platform, architecture, operatingSystem] of [['win32','x64','windows'],['darwin','x64','macos'],['darwin','arm64','macos']]) {
 const name = 'drinks-manufacturing-0.1.0-'+platform+'-'+architecture+'.tar.gz';
 const path = join(dir,name);
 const descriptor = JSON.parse(await readFile(join(dir,'drinks-manufacturing-'+platform+'-'+architecture+'.backend.json'),'utf8'));
 const entryPoint = platform==='win32'?'backend/runtime.exe':'backend/runtime';
 assert.equal(descriptor.kind,'executable-v1'); assert.equal(descriptor.platform,platform); assert.equal(descriptor.architecture,architecture); assert.equal(descriptor.entryPoint,entryPoint);
 const temp = await mkdtemp(join(tmpdir(),'beverage-sign-'));
 try {
  await tar.t({file:path,onentry:e=>{assert.ok(['File','Directory'].includes(e.type)); assert.ok(e.path.startsWith('drinks-manufacturing/')); assert.ok(!e.path.split('/').includes('..'));}});
  await tar.x({file:path,cwd:temp,strict:true});
  const root=join(temp,'drinks-manufacturing');
  const meta=JSON.parse(await readFile(join(root,'industry-package.json'),'utf8'));
  assert.equal(meta.industryId,'BEVERAGE_WATER_MANUFACTURING'); assert.equal(meta.packageName,'drinks-manufacturing'); assert.equal(meta.version,'0.1.0'); assert.equal(meta.entryPoint,'index.html'); assert.equal(meta.migrationVersion,'0002_delivery'); assert.equal(meta.backendEntryPoint,'migrations/README.md');
  assert.match(meta.minimumCoreVersion,/^\d+\.\d+\.\d+$/);
  minimumCoreVersion ??= meta.minimumCoreVersion; assert.equal(meta.minimumCoreVersion,minimumCoreVersion);
  assert.ok((await lstat(join(root,entryPoint))).isFile()); assert.equal(hash(await readFile(join(root,entryPoint))),descriptor.sha256);
  assert.ok((await lstat(join(root,'index.html'))).isFile());
 } finally { await rm(temp,{recursive:true,force:true}); }
 const bytes=await readFile(path);
 assets.push({operatingSystem,architecture,downloadUrl:'https://github.com/FerochiDenarius/YenkasaBusinessSuite/releases/download/beverage-staging-'+runId+'/'+name,packageSizeBytes:bytes.length,sha256:hash(bytes),archiveFormat:'tar.gz',backendRuntime:descriptor});
}
const manifest={schemaVersion:1,industryId:'BEVERAGE_WATER_MANUFACTURING',industryName:'Beverage and Water Manufacturing',description:'Beverage and water manufacturing',packageName:'drinks-manufacturing',version:'0.1.0',minimumCoreVersion,releaseDate:new Date().toISOString(),releaseChannel:'preview',availability:'available',migrationVersion:'0002_delivery',entryPoint:'index.html',backendEntryPoint:'migrations/README.md',assets};
const key=createPrivateKey(process.env.INDUSTRY_SIGNING_PRIVATE_KEY);
assert.equal(createPublicKey(key).export({type:'spki',format:'pem'}).toString(),trusted);
const signature=sign(null,Buffer.from(canonical(manifest)),key);
assert.ok(verify(null,Buffer.from(canonical(manifest)),trusted,signature));
await writeFile(join(dir,'beverage-staging-manifest.json'),JSON.stringify({...manifest,signature:{algorithm:'Ed25519',keyId:'yenkasa-industry-2026-01',value:signature.toString('base64')}},null,2));
console.log('Verified three archives and signed standalone staging manifest; release URLs are reserved, not published.');
