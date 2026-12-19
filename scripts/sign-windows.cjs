const { execFileSync } = require('node:child_process');
const { join } = require('node:path');

function signWindows(file, requiredPublisher = false, verifyOnly = false) {
  const script = join(__dirname, 'sign-windows.ps1');
  console.log(`[windows-signing] ${verifyOnly ? 'Verifying' : 'Signing/verifying'} ${file}`);
  execFileSync(process.env.YENKASA_POWERSHELL || 'powershell.exe', [
    '-NoProfile', '-NonInteractive', '-File', script, '-Path', file,
    ...(requiredPublisher ? ['-RequiredPublisher'] : []),
    ...(verifyOnly ? ['-VerifyOnly'] : []),
  ], { stdio: 'inherit', timeout: 240_000, windowsHide: true });
  console.log(`[windows-signing] Completed ${file}`);
}

exports.sign = ({ path }) => signWindows(path);
exports.signWindows = signWindows;
