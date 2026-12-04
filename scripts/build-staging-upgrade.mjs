import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { signWindows } from './sign-windows.cjs';
import { existsSync } from 'node:fs';
import { extractFile } from '@electron/asar';
import { load as loadYaml } from 'js-yaml';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtinModules } from 'node:module';
import { build as compile } from 'vite';
import { build, Platform } from 'electron-builder';

const app = fileURLToPath(new URL('../apps/desktop/', import.meta.url));
const [requiredVersion, version] = process.argv.slice(2);
if (process.platform !== 'win32' || ![requiredVersion, version].every(value => /^\d+\.\d+\.\d+$/.test(value ?? ''))) {
  throw new Error('Usage on Windows: node scripts/build-staging-upgrade.mjs <installed-version> <new-version>');
}
if (version.localeCompare(requiredVersion, undefined, { numeric: true }) <= 0) throw new Error('The upgrade version must be newer.');
const nsis = process.env.YENKASA_MAKENSIS ?? join(process.env.LOCALAPPDATA ?? '', 'electron-builder', 'Cache', 'nsis', 'nsis-3.0.4.1', 'makensis.exe');
if (!existsSync(nsis)) throw new Error('Set YENKASA_MAKENSIS to the installed makensis.exe.');
const telemetry = JSON.parse(await readFile(join(app, 'packaging/telemetry-client.json'), 'utf8'));
if (telemetry.enrollmentToken) throw new Error('Remove the embedded enrollment token before packaging.');
const output = process.env.YENKASA_STAGING_OUTPUT
  ? resolve(process.env.YENKASA_STAGING_OUTPUT) : join(app, 'release-staging-updates', version);
if (!/^[a-f0-9]{40}$/i.test(process.env.YENKASA_WINDOWS_SIGNING_THUMBPRINT ?? '')) {
  throw new Error('Set YENKASA_WINDOWS_SIGNING_THUMBPRINT before building a staging release.');
}
const standalone = process.env.YENKASA_BUILD_STANDALONE === '1';
const localApi = process.env.YENKASA_LOCAL_API_OUTPUT && resolve(process.env.YENKASA_LOCAL_API_OUTPUT);
if (!localApi || !existsSync(join(localApi, 'local-api.exe'))) {
  throw new Error('Build the current local API and set YENKASA_LOCAL_API_OUTPUT before packaging a staging release.');
}
const progress = message => console.log(`[staging-build] ${message}`);
progress('Signing packaged local API.');
signWindows(join(localApi, 'local-api.exe'), true);
progress('Local API signature verified.');
const renderer = join(output, 'compiled');
await mkdir(output, { recursive: true });
function run(command, args) {
  const result = spawnSync(command, args, { cwd: app, stdio: 'inherit', timeout: 10 * 60_000 });
  if (result.error?.code === 'ETIMEDOUT') throw new Error('NSIS compilation exceeded 10 minutes.');
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed with exit code ${result.status}`);
}

process.chdir(app);
const { default: config } = await import(new URL('../apps/desktop/electron.vite.config.ts', import.meta.url));
const external = [...builtinModules, ...builtinModules.map(name => 'node:' + name), 'electron', 'tar'];
for (const [name, entryFileNames] of [['main', 'index.js'], ['preload', 'index.mjs']]) {
  progress(`Compiling Electron ${name}.`);
  await compile({
    configFile: false,
    build: {
      outDir: join(renderer, name),
      emptyOutDir: true,
      target: 'node20',
      minify: false,
      lib: { entry: join(app, 'src', name, 'index.ts'), formats: ['es'] },
      rollupOptions: {
        external,
        output: { entryFileNames, banner: name === 'main' ? 'const __dirname = import.meta.dirname;' : undefined },
      },
    },
  });
  progress(`Electron ${name} compiled.`);
}
progress('Compiling the Electron renderer.');
await compile({
  ...config.renderer,
  configFile: false,
  root: join(app, 'src', 'renderer'),
  base: './',
  build: {
    outDir: join(renderer, 'renderer'),
    emptyOutDir: true,
    target: 'chrome130',
    rollupOptions: { input: join(app, 'src', 'renderer', 'index.html') },
  },
});
progress('Renderer compiled. Preparing Electron Builder configuration.');
const builderConfig = join(output, 'staging-builder.json');
const baseConfig = loadYaml(await readFile(join(app, 'electron-builder.yml'), 'utf8'));
await writeFile(builderConfig, JSON.stringify({
  ...baseConfig,
  ...(localApi ? {
    extraResources: baseConfig.extraResources.map(resource =>
      resource.to === 'local-api' ? { ...resource, from: localApi } : resource),
  } : {}),
  ...(standalone ? {
    nsis: { ...baseConfig.nsis, perMachine: true, guid: '69847e6f-d196-5259-bd91-d9ba44f08f9b' },
  } : {}),
  directories: { output },
  files: [{ from: renderer, to: 'out' }, 'package.json'],
  extraMetadata: { version, yenkasaStagingUpdater: true },
  win: {
    ...baseConfig.win,
    sign: fileURLToPath(new URL('./sign-windows.cjs', import.meta.url)),
    signingHashAlgorithms: ['sha256'],
  },
  forceCodeSigning: true,
  npmRebuild: false,
}));
progress(standalone ? 'Electron Builder packaging Windows x64 and compiling the standalone NSIS installer.' : 'Electron Builder packaging Windows x64.');
await build({
  projectDir: app,
  targets: Platform.WINDOWS.createTarget(standalone ? 'nsis' : 'dir', 1),
  publish: 'never',
  config: builderConfig,
});
progress('Electron Builder finished. Verifying packaged application signature and updater metadata.');
signWindows(join(output, 'win-unpacked', 'YenkasaBusinessSuite.exe'), true, true);
const archive = join(output, 'win-unpacked', 'resources', 'app.asar');
const packaged = JSON.parse(extractFile(archive, 'package.json').toString());
if (packaged.version !== version || packaged.yenkasaStagingUpdater !== true ||
    !extractFile(archive, join('out', 'main', 'index.js')).includes('updates:install') ||
    !extractFile(archive, join('out', 'preload', 'index.mjs')).includes('updates:state')) {
  throw new Error('The packaged desktop does not contain the requested staging updater.');
}
extractFile(archive, join('out', 'renderer', 'index.html'));
const artifact = join(output, `YenkasaBusinessSuite-StagingUpgrade-${requiredVersion}-to-${version}-x64.exe`);
progress('Compiling the staging upgrade installer with NSIS.');
run(nsis, [
  '/V3', '/DOUTPUT_FILE=' + artifact, '/DREQUIRED_VERSION=' + requiredVersion,
  '/DRELEASE_VERSION=' + version, '/DPAYLOAD_DIR=' + join(output, 'win-unpacked'),
  join(app, 'staging-upgrade.nsi'),
]);
progress('Upgrade NSIS compilation finished. Signing the staging upgrade installer.');
signWindows(artifact, true);
const artifacts = [artifact];
if (standalone) artifacts.push(join(output, `YenkasaBusinessSuite-${version}-x64.exe`));
const sums = [];
for (const file of artifacts) {
  signWindows(file, true, true);
  progress(`Generating SHA-256 for ${file.split(/[\\/]/).pop()}.`);
  const digest = createHash('sha256').update(await readFile(file)).digest('hex');
  sums.push(`${digest}  ${file.split(/[\\/]/).pop()}`);
}
await writeFile(join(output, 'SHA256SUMS.txt'), sums.join('\n') + '\n');
progress('Signature verification and checksum generation finished.');
console.log(artifact);
