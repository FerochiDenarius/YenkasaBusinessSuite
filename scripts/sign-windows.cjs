const { execFileSync } = require('node:child_process');
const { join } = require('node:path');

function signWindows(file, requiredPublisher = false, verifyOnly = false) {
  const script = join(__dirname, 'sign-windows.ps1');
  execFileSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-File', script, '-Path', file,
    ...(requiredPublisher ? ['-RequiredPublisher'] : []),
    ...(verifyOnly ? ['-VerifyOnly'] : []),
  ], { stdio: 'inherit', timeout: 8 * 60_000 });
}

exports.sign = ({ path }) => signWindows(path);
exports.signWindows = signWindows;
