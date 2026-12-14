import { describe, it, expect } from 'vitest';
import { mkdtemp, writeFile, chmod, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ExecutableIndustryRuntime } from './executable-industry-runtime';

describe('executable runtime process boundary', () => {
  it.skipIf(process.platform === 'win32')('explains a packaged migration mismatch and redacts diagnostic secrets', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'yenkasa-runtime-mismatch-'));
    const executable = join(dir, 'runtime');
    await writeFile(executable, '#!' + process.execPath + '\n' + `
process.stderr.write("alembic.util.exc.CommandError: Can't locate revision identified by '0006_cloud_delivery'\\n");
process.stderr.write("DATABASE_URL=postgresql://admin:private@database.example/workspace\\n");
process.exit(1);
`);
    await chmod(executable, 0o700);
    const runtime = new ExecutableIndustryRuntime(async () => executable, 3000);
    try {
      await expect(runtime.start({ id: 'test-workspace', industryId: 'BEVERAGE_WATER_MANUFACTURING', dataDirectory: dir }))
        .rejects.toThrow('older than this workspace database (migration 0006_cloud_delivery)');
      const log = await readFile(join(dir, 'runtime-logs', 'runtime.jsonl'), 'utf8');
      expect(log).toContain('0006_cloud_delivery');
      expect(log).not.toContain('private');
      expect(log).not.toContain('database.example');
    } finally {
      await runtime.stop();
      await rm(dir, { recursive: true, force: true });
    }
  });
  it.skipIf(process.platform === 'win32')('authenticates over loopback and shuts down on parent EOF', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'yenkasa-runtime-'));
    const executable = join(dir, 'runtime');
    await writeFile(executable, '#!' + process.execPath + '\n' + `
const http = require('node:http');
const env = process.env;
const server = http.createServer((req,res) => {
  if(req.headers.authorization !== 'Bearer '+env.YENKASA_INTERNAL_TOKEN) {res.writeHead(401);res.end();return;}
  res.setHeader('Content-Type','application/json');
  if(req.url === '/health') res.end(JSON.stringify({port:server.address().port,workspaceId:env.YENKASA_WORKSPACE_ID,industryId:env.YENKASA_WORKSPACE_INDUSTRY}));
  else if(req.url === '/internal/auth/introspect') res.end(JSON.stringify({active:true}));
  else {res.writeHead(404);res.end();}
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({port:server.address().port})));
process.stdin.resume();
process.stdin.on('end',()=>server.close(()=>process.exit(0)));
`);
    await chmod(executable, 0o700);
    const runtime = new ExecutableIndustryRuntime(async () => executable, 10000);
    try {
      const endpoint = await runtime.start({id:'test-workspace',industryId:'BEVERAGE_WATER_MANUFACTURING',dataDirectory:dir});
      expect(endpoint.workspaceId).toBe('test-workspace');
      expect(await runtime.auth('introspect',{token:'test'})).toEqual({active:true});
      expect((await fetch('http://127.0.0.1:'+endpoint.port+'/health')).status).toBe(401);
      await runtime.stop();
      await expect(runtime.auth('introspect',{})).rejects.toThrow('Runtime unavailable');
    } finally {
      await runtime.stop();
      await rm(dir,{recursive:true,force:true});
    }
  }, 30000);
});
