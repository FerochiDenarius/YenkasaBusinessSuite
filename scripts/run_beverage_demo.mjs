import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const suiteRoot = fileURLToPath(new URL('..', import.meta.url));
const source = resolve(suiteRoot, '../BeverageManufacturingDemo');
const main = resolve(suiteRoot, 'apps/desktop/src/main/beverage-demo.cjs');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(executable, args, cwd) {
  const child = spawnSync(executable, args, { cwd, stdio: 'inherit' });
  if (child.error) throw child.error;
  if (child.status !== 0) process.exit(child.status ?? 1);
}

run(npm, ['run', 'build'], source);
run(require('electron'), [main, resolve(source, 'dist/index.html')], suiteRoot);
