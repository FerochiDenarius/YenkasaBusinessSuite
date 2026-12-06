import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { builtinModules } from 'node:module';
import { join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extractFile } from '@electron/asar';
import { build as compile } from 'vite';
import { build, Platform } from 'electron-builder';
import { load as loadYaml } from 'js-yaml';

const root = fileURLToPath(new URL('../', import.meta.url));
const app = join(root, 'apps', 'desktop');
const [version, requestedOutput] = process.argv.slice(2);
const thumbprint = '12766A0DA443BC67D77CFC4F00D15248903DCF98';
const localApiDirectory = process.env.YENKASA_LOCAL_API_OUTPUT
  ? resolve(process.env.YENKASA_LOCAL_API_OUTPUT)
  : '';

if (process.platform !== 'win32' || !/^\d+\.\d+\.\d+$/.test(version ?? '') || !requestedOutput) {
  throw new Error('Usage on Windows: node scripts/build-electron-updater-manual.mjs <version> <new-output-directory>');
}
if (!localApiDirectory || !existsSync(join(localApiDirectory, 'local-api.exe'))) {
  throw new Error('Set YENKASA_LOCAL_API_OUTPUT to a directory containing the freshly built local-api.exe.');
}

const output = resolve(requestedOutput);
if (existsSync(output)) throw new Error(`Refusing to overwrite existing release output: ${output}`);
await mkdir(output, { recursive: true });

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed with exit code ${result.status}`);
}

function runPowerShell(command) {
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();
}

async function findSignTool() {
  const configured = process.env.YENKASA_SIGNTOOL;
  if (configured) {
    if (!existsSync(configured)) throw new Error(`YENKASA_SIGNTOOL does not exist: ${configured}`);
    return configured;
  }
  const sdk = join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Windows Kits', '10', 'bin');
  if (!existsSync(sdk)) throw new Error('Set YENKASA_SIGNTOOL to the installed Windows SDK SignTool.');
  const versions = (await readdir(sdk, { withFileTypes: true }))
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort((left, right) => right.localeCompare(left, undefined, { numeric: true }));
  const tool = versions.map(version => join(sdk, version, 'x64', 'signtool.exe')).find(existsSync);
  if (!tool) throw new Error('Set YENKASA_SIGNTOOL to the installed Windows SDK SignTool.');
  return tool;
}

function readSignature(path) {
  const literalPath = path.replace(/'/g, "''");
  return runPowerShell(
    `$s=Get-AuthenticodeSignature -LiteralPath '${literalPath}'; ` +
    `'{0}|{1}|{2}' -f $s.Status,$s.SignerCertificate.Thumbprint,$s.TimeStamperCertificate.Thumbprint`,
  ).split('|');
}

function inspectSignature(path) {
  const [status, signerThumbprint, timestampThumbprint] = readSignature(path);
  if (status !== 'Valid' || signerThumbprint?.toUpperCase() !== thumbprint ||
      !timestampThumbprint || timestampThumbprint === '') {
    throw new Error(`Invalid or unexpected Yenkasa Authenticode signature: ${path} (${status}|${signerThumbprint}|${timestampThumbprint})`);
  }
  return { status, thumbprint: signerThumbprint, timestamped: true };
}

const localApi = join(localApiDirectory, 'local-api.exe');
const [localApiStatus, localApiThumbprint, localApiTimestamp] = readSignature(localApi);
if (localApiStatus === 'NotSigned') {
  const signTool = await findSignTool();
  run(signTool, [
    'sign', '/sha1', thumbprint, '/fd', 'SHA256',
    '/tr', 'http://timestamp.digicert.com', '/td', 'SHA256', localApi,
  ]);
  run(signTool, ['verify', '/pa', '/all', '/tw', localApi]);
} else if (localApiStatus !== 'Valid' || localApiThumbprint?.toUpperCase() !== thumbprint || !localApiTimestamp) {
  throw new Error(`The local API has an invalid or unexpected Yenkasa signature (${localApiStatus}|${localApiThumbprint}).`);
}
inspectSignature(localApi);

const compiled = join(output, 'compiled');
const { default: viteConfig } = await import(new URL('../apps/desktop/electron.vite.config.ts', import.meta.url));
const external = [
  ...builtinModules,
  ...builtinModules.map(name => `node:${name}`),
  'electron',
  'electron-updater',
  'tar',
];

for (const [name, entryFileNames] of [['main', 'index.js'], ['preload', 'index.mjs']]) {
  await compile({
    configFile: false,
    build: {
      outDir: join(compiled, name),
      emptyOutDir: true,
      target: 'node20',
      minify: false,
      lib: { entry: join(app, 'src', name, 'index.ts'), formats: ['es'] },
      rollupOptions: {
        external,
        output: {
          entryFileNames,
          banner: name === 'main' ? 'const __dirname = import.meta.dirname;' : undefined,
        },
      },
    },
  });
}

await compile({
  ...viteConfig.renderer,
  configFile: false,
  root: join(app, 'src', 'renderer'),
  base: './',
  build: {
    ...viteConfig.renderer.build,
    outDir: join(compiled, 'renderer'),
    emptyOutDir: true,
    target: 'chrome130',
    rollupOptions: { input: join(app, 'src', 'renderer', 'index.html') },
  },
});

const baseConfig = loadYaml(await readFile(join(app, 'electron-builder.yml'), 'utf8'));
const builderConfig = join(output, 'electron-builder.json');
await writeFile(builderConfig, JSON.stringify({
  ...baseConfig,
  directories: { ...baseConfig.directories, output },
  files: [{ from: compiled, to: 'out' }, 'package.json'],
  extraResources: baseConfig.extraResources.map(resource =>
    resource.to === 'local-api' ? { ...resource, from: localApiDirectory } : resource),
  extraMetadata: { version },
  npmRebuild: false,
}));

await build({
  projectDir: app,
  targets: Platform.WINDOWS.createTarget('nsis', 1),
  publish: 'never',
  config: builderConfig,
});

const archive = join(output, 'win-unpacked', 'resources', 'app.asar');
const packageJson = JSON.parse(extractFile(archive, 'package.json').toString());
const mainBundle = extractFile(archive, join('out', 'main', 'index.js')).toString();
const rendererHtml = extractFile(archive, join('out', 'renderer', 'index.html')).toString();
const hasCommonJsCompatibleUpdaterImport =
  /import\s+updater\s+from\s+["']electron-updater["']/.test(mainBundle) &&
  /const\s*\{\s*autoUpdater\s*\}\s*=\s*updater/.test(mainBundle);
if (!hasCommonJsCompatibleUpdaterImport) {
  throw new Error('The packaged application does not preserve the CommonJS-compatible electron-updater import.');
}
if (packageJson.version !== version || !mainBundle.includes('electron-updater') ||
    !mainBundle.includes('updates:install') || !rendererHtml.includes('assets/')) {
  throw new Error('The packaged application does not contain the requested version and updater integration.');
}

const installer = join(output, `YenkasaBusinessSuite-${version}-x64.exe`);
const installerSignature = inspectSignature(installer);
const installerBytes = await readFile(installer);
const sha256 = createHash('sha256').update(installerBytes).digest('hex');
const sha512 = createHash('sha512').update(installerBytes).digest('base64');
await writeFile(join(output, 'SHA256SUMS.txt'), `${sha256}  ${installer.split(/[\\/]/).pop()}\n`);
console.log(JSON.stringify({
  version,
  installer,
  size: installerBytes.length,
  sha256,
  sha512,
  signerThumbprint: installerSignature.thumbprint,
  timestamped: installerSignature.timestamped,
}, null, 2));
