import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const beverageRepository = resolve(root, '../BeverageManufacturing');
const beveragePackagePath = join(beverageRepository, 'package.json');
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
  if (beveragePackage?.name === 'drinks-manufacturing') {
    beverageBuildDirectory = await mkdtemp(join(tmpdir(), 'yenkasa-beverage-frontend-'));
    await run(npm, ['run', 'build'], {
      cwd: beverageRepository,
      env: { ...process.env, SUITE_BEVERAGE_BUILD_DIR: beverageBuildDirectory },
    });
  }

  await run(npm, ['--workspace', 'apps/desktop', 'run', 'dev'], {
    cwd: root,
    env: {
      ...process.env,
      ...(beverageBuildDirectory ? { YENKASA_BEVERAGE_FRONTEND_DIR: beverageBuildDirectory } : {}),
      ...(existsSync(join(beverageRepository, 'backend', 'host_entry.py'))
        ? { YENKASA_BEVERAGE_BACKEND_DIR: join(beverageRepository, 'backend') }
        : {}),
    },
  });
} finally {
  if (beverageBuildDirectory) await rm(beverageBuildDirectory, { recursive: true, force: true });
}
