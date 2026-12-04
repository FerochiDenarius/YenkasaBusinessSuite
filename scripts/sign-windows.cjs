const { execFileSync } = require('node:child_process');
const { join } = require('node:path');

function signWindows(file, requiredPublisher = false, verifyOnly = false) {
  const script = join(__dirname, 'sign-windows.ps1');

  const systemRoot = process.env.SystemRoot || 'C:\\Windows';

  const powershell = join(
    systemRoot,
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe'
  );

  const env = { ...process.env };

  for (const key of Object.keys(env)) {
    if (key.toLowerCase() === 'psmodulepath') {
      delete env[key];
    }
  }

  env.PSModulePath = join(
    systemRoot,
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'Modules'
  );

  console.log('[signing-wrapper] Using Windows PowerShell:', powershell);

  execFileSync(powershell, [
    '-NoProfile', '-NonInteractive', '-File', script, '-Path', file,
    ...(requiredPublisher ? ['-RequiredPublisher'] : []),
    ...(verifyOnly ? ['-VerifyOnly'] : []),
  ], {
    env,
    stdio: 'inherit',
    timeout: 8 * 60_000
  });
}

exports.sign = ({ path }) => signWindows(path);
exports.signWindows = signWindows;