import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const requestedBeverageSource = process.env.YENKASA_BEVERAGE_SOURCE_DIR;
const beverageRepository = requestedBeverageSource
  ? resolve(requestedBeverageSource)
  : resolve(root, '../BeverageManufacturingOriginalIntegration');
const beveragePackagePath = join(beverageRepository, 'package.json');
const beverageBackendDirectory = join(beverageRepository, 'backend');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(command, args, options = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (signal) reject(new Error(`${command} stopped by ${signal}`));
      else if (code !== 0) reject(new Error(`${command} exited with code ${code}`));
      else resolvePromise();
    });
  });
}

let beverageBuildDirectory;
try {
  const beveragePackage = existsSync(beveragePackagePath)
    ? JSON.parse(readFileSync(beveragePackagePath, 'utf8'))
    : null;
  if (requestedBeverageSource && beveragePackage?.name !== 'drinks-manufacturing') {
    throw new Error(`Beverage source checkout not found at ${beverageRepository}.`);
  }
  if (beveragePackage?.name === 'drinks-manufacturing') {
    if (!existsSync(join(beverageBackendDirectory, 'host_entry.py'))) {
      throw new Error(`Beverage backend source is missing at ${beverageBackendDirectory}.`);
    }
    const revision = spawnSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: beverageRepository, encoding: 'utf8',
    }).stdout?.trim();
    console.info(`[beverage-dev] Building ${beverageRepository}${revision ? ` at ${revision} (working tree)` : ''}`);
    beverageBuildDirectory = await mkdtemp(join(tmpdir(), 'yenkasa-beverage-frontend-'));
    await run(npm, ['run', 'build'], {
      cwd: beverageRepository,
      env: { ...process.env, SUITE_BEVERAGE_BUILD_DIR: beverageBuildDirectory },
    });
  }

  const desktopArgs = process.argv.slice(2);
  await run(npm, ['--workspace', 'apps/desktop', 'run', 'dev', ...(desktopArgs.length ? ['--', ...desktopArgs] : [])], {
    cwd: root,
    env: {
      ...process.env,
      ...(beverageBuildDirectory ? {
        YENKASA_BEVERAGE_FRONTEND_DIR: beverageBuildDirectory,
        YENKASA_BEVERAGE_BACKEND_DIR: beverageBackendDirectory,
      } : {}),
    },
  });
} finally {
  if (beverageBuildDirectory) await rm(beverageBuildDirectory, { recursive: true, force: true });
}
