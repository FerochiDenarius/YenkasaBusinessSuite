import { createHash, verify as verifySignature } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readFile, readdir, realpath, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import * as tar from 'tar';
import { isBackendDescriptor, resolveVerifiedBackend } from './industry-backend-package';
import { compare, version } from './update-protocol.mjs';
import {
  industryRegistryReleaseApi,
  trustedIndustrySigningKeys,
  type IndustryId,
  type IndustryReleaseAsset,
  type IndustryReleaseManifest,
} from '@yenkasa/industry-registry';

const MAX_MANIFEST_BYTES = 1024 * 1024;
const MAX_PACKAGE_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_EXTRACTED_BYTES = 3 * 1024 * 1024 * 1024;
const ALLOWED_DOWNLOAD_HOSTS = new Set(['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com']);

const SERVER_ORIGIN = 'https://yenkasa-update-server-staging.enkasa-ontrol-enter.workers.dev';
const SERVER_KEY_ID = 'yenkasa-staging-2026-12-r2';
const SERVER_KEY = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAN3+I57MGlCEHv5rcfTItu8cBy/DqhepyVg/+m/qfMSQ=\n-----END PUBLIC KEY-----\n';
const SERVER_INDUSTRIES = {
  BUILDERS_STOCK_MANAGEMENT: ['builders-stock', 'Builders Stock Management', '0006_inventory_restructuring'],
  SCHOOL_MANAGEMENT: ['school-management', 'School Management', '0008_school_management_setup'],
  BLOCK_FACTORY_MANUFACTURING: ['block-factory', 'Block Factory Manufacturing', '0007_manufacturing_engine'],
  BEVERAGE_WATER_MANUFACTURING: ['drinks-manufacturing', 'Beverage and Water Manufacturing', '0002_delivery'],
} as const;

function serverManifest(envelope: NonNullable<IndustryReleaseManifest['serverEnvelope']>, industryId: keyof typeof SERVER_INDUSTRIES, publicKey = SERVER_KEY): IndustryReleaseManifest | null {
  try {
    const m = envelope.manifest;
    const sig = envelope.signature;
    const [packageName, industryName, migrationVersion] = SERVER_INDUSTRIES[industryId];
    if (sig.algorithm !== 'Ed25519' || sig.keyId !== SERVER_KEY_ID ||
        !verifySignature(null, Buffer.from(canonicalIndustryJson(m)), publicKey, Buffer.from(sig.value, 'base64')) ||
        m.schemaVersion !== 1 || m.environment !== 'staging' || m.application !== 'business-suite' ||
        m.industry !== (industryId === 'BEVERAGE_WATER_MANUFACTURING' ? 'water-drinks-manufacturing' : packageName) || !/^[a-f0-9]{32}$/.test(String(m.id)) ||
        typeof m.version !== 'string' || !isSemver(m.version) ||
        typeof m.minimumCoreVersion !== 'string' || !isSemver(m.minimumCoreVersion) ||
        (m.os !== 'windows' && m.os !== 'macos') || (m.arch !== 'x64' && m.arch !== 'arm64') ||
        (m.channel !== 'beta' && m.channel !== 'stable') ||
        typeof m.filename !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.tar\.gz$/.test(m.filename) ||
        typeof m.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(m.sha256) ||
        typeof m.size !== 'number' || !Number.isSafeInteger(m.size) || m.size < 1 || m.size > MAX_PACKAGE_BYTES) return null;
    if (industryId === 'BEVERAGE_WATER_MANUFACTURING' &&
        !isBackendDescriptor(m.backendRuntime, m.os === 'windows' ? 'win32' : 'darwin', m.arch)) return null;
    return { schemaVersion: 1, industryId, industryName, description: typeof m.notes === 'string' ? m.notes : '', packageName,
      version: m.version, minimumCoreVersion: m.minimumCoreVersion, releaseDate: '',
      releaseChannel: m.channel === 'beta' ? 'preview' : 'stable', availability: 'available', migrationVersion,
      entryPoint: 'index.html', backendEntryPoint: 'migrations/README.md',
      assets: [{ operatingSystem: m.os, architecture: m.arch, downloadUrl: SERVER_ORIGIN + '/v1/packages/' + m.id,
        packageSizeBytes: m.size, sha256: m.sha256, archiveFormat: 'tar.gz' }], signature: sig, serverEnvelope: envelope };
  } catch { return null; }
}

export type PackageTransferSnapshot = {
  industryId: IndustryId;
  state: 'downloading' | 'paused' | 'complete' | 'failed' | 'cancelled';
  percent: number;
  transferredBytes: number;
  totalBytes: number;
  bytesPerSecond: number | null;
  secondsRemaining: number | null;
  error?: string;
};

export type IndustryDiscoveryStatus = {
  status: 'available' | 'unpublished' | 'network-error' | 'incompatible' | 'verification-failed';
  message?: string;
};
export type IndustryDiscoveryResult = {
  packages: IndustryReleaseManifest[];
  statuses: Partial<Record<IndustryId, IndustryDiscoveryStatus>>;
};

type PackageManagerOptions = {
  rootPath: string;
  platform: NodeJS.Platform;
  architecture: string;
  coreVersion: string;
  schoolBaseline?: string;
  /** Old Builders packages contain the removed database picker. */
  buildersMinimumVersion?: string;
  onProgress: (snapshot: PackageTransferSnapshot) => void;
  releaseApiUrl?: string;
  trustedKeys?: Record<string, string>;
  /** Main-process dependency for isolated staging fixtures. The application uses the pinned key. */
  stagingPublicKey?: string;
  allowedDownloadHosts?: ReadonlySet<string>;
  /** Uses Electron's network stack in production so proxy, DNS and certificate settings match the desktop app. */
  fetchImpl?: typeof fetch;
};

type DownloadJob = {
  manifest: IndustryReleaseManifest;
  asset: IndustryReleaseAsset;
  filePath: string;
  state: PackageTransferSnapshot['state'];
  controller?: AbortController;
  promise?: Promise<void>;
  transferredBytes: number;
  error?: string;
};

export class IndustryPackageManager {
  private job?: DownloadJob;
  private readonly packageRoot: string;
  private readonly downloadRoot: string;

  constructor(private readonly options: PackageManagerOptions) {
    this.packageRoot = join(options.rootPath, 'industry-packages');
    this.downloadRoot = join(this.packageRoot, 'downloads');
  }

  async availablePackages(): Promise<IndustryReleaseManifest[]> {
    return (await this.discoverPackages()).packages;
  }

  async discoverPackages(): Promise<IndustryDiscoveryResult> {
    if (this.options.releaseApiUrl) {
      try {
        const packages = await this.legacyPackages();
        return { packages, statuses: Object.fromEntries((Object.keys(SERVER_INDUSTRIES) as IndustryId[]).map(id => [id, packages.some(item => item.industryId === id) ? { status: 'available' as const } : { status: 'unpublished' as const }])) };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { packages: [], statuses: Object.fromEntries((Object.keys(SERVER_INDUSTRIES) as IndustryId[]).map(id => [id, { status: 'network-error' as const, message }])) };
      }
    }
    const industryIds = Object.keys(SERVER_INDUSTRIES) as Array<keyof typeof SERVER_INDUSTRIES>;
    const statuses: Partial<Record<IndustryId, IndustryDiscoveryStatus>> = {};
    const results = await Promise.allSettled(industryIds.map(async industryId => {
      const url = new URL('/v1/check', SERVER_ORIGIN);
      url.search = new URLSearchParams({ application: 'business-suite', industry: industryId === 'BEVERAGE_WATER_MANUFACTURING' ? 'water-drinks-manufacturing' : SERVER_INDUSTRIES[industryId][0], version: '0.0.0', coreVersion: this.options.coreVersion, channel: 'beta', os: this.osName(), arch: this.archName() }).toString();
      const response = await fetchWithRetry(this.options.fetchImpl ?? fetch, url.toString(), { redirect: 'error' });
      console.info(`[industry-discovery] ${industryId} HTTP ${response.status} core=${this.options.coreVersion} platform=${this.osName()} arch=${this.archName()}`);
      if (!response.ok) throw new Error(`Industry update service request failed (HTTP ${response.status}).`);
      const body = JSON.parse((await readBoundedResponse(response, MAX_MANIFEST_BYTES)).toString('utf8'));
      if (body.update === null) {
        const result = await this.probeIndustryAvailability(industryId);
        statuses[industryId] = result;
        const status = result.status;
        console.info(`[industry-discovery] ${industryId}: ${status}`);
        return null;
      }
      const manifest = serverManifest(body.update, industryId, this.options.stagingPublicKey);
      if (!manifest) {
        statuses[industryId] = { status: 'verification-failed', message: 'Signature or release metadata verification failed.' };
        throw new Error('Invalid signed industry release: signature or metadata verification failed.');
      }
      if (!manifest.assets.some(asset => this.isCompatible(manifest, asset))) {
        statuses[industryId] = { status: 'incompatible', message: 'The release does not support this Suite version or platform.' };
        throw new Error('Industry release is incompatible with this Suite version or platform.');
      }
      statuses[industryId] = { status: 'available' };
      console.info(`[industry-discovery] ${industryId}: verified v${manifest.version}`);
      return manifest;
    }));
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        const message = result.reason instanceof Error ? result.reason.message : String(result.reason);
        statuses[industryIds[index]] ??= { status: 'network-error', message };
        console.error(`[industry-discovery] ${industryIds[index]}:`, message);
      }
    });
    const packages = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
    const legacy = await this.legacyPackages().catch(() => []);
    for (const item of legacy) {
      if (item.industryId === 'BUILDERS_STOCK_MANAGEMENT') continue;
      if (!packages.some(p => p.industryId === item.industryId)) packages.push(item);
      statuses[item.industryId] = { status: 'available' };
    }
    const filteredPackages = packages.filter(m => m.industryId !== 'SCHOOL_MANAGEMENT' || !this.options.schoolBaseline || compareVersions(m.version, this.options.schoolBaseline) > 0);
    return { packages: filteredPackages, statuses };
  }

  private async probeIndustryAvailability(industryId: keyof typeof SERVER_INDUSTRIES): Promise<IndustryDiscoveryStatus> {
    const combinations = [
      ['windows', 'x64'], ['macos', 'x64'], ['macos', 'arm64'],
    ] as const;
    let probeFailed = false;
    for (const [os, arch] of combinations) {
      const url = new URL('/v1/check', SERVER_ORIGIN);
      url.search = new URLSearchParams({
        application: 'business-suite', industry: industryId === 'BEVERAGE_WATER_MANUFACTURING' ? 'water-drinks-manufacturing' : SERVER_INDUSTRIES[industryId][0], version: '0.0.0',
        coreVersion: '9999.9999.9999', channel: 'beta', os, arch,
      }).toString();
      try {
        const response = await fetchWithRetry(this.options.fetchImpl ?? fetch, url.toString(), { redirect: 'error' });
        if (!response.ok) throw new Error(`Industry update service request failed (HTTP ${response.status}).`);
        const body = JSON.parse((await readBoundedResponse(response, MAX_MANIFEST_BYTES)).toString('utf8'));
        if (body.update === null) continue;
        if (!serverManifest(body.update, industryId, this.options.stagingPublicKey)) {
          return { status: 'verification-failed', message: 'A release exists, but its signature or metadata could not be verified.' };
        }
        return { status: 'incompatible', message: 'A release exists, but it does not support this Suite version or platform.' };
      } catch (error) {
        probeFailed = true;
        console.error(`[industry-discovery] ${industryId} compatibility probe ${os}/${arch}:`, error instanceof Error ? error.message : String(error));
      }
    }
    return probeFailed
      ? { status: 'network-error', message: 'Could not confirm whether a compatible industry release exists. Check the connection and retry.' }
      : { status: 'unpublished' };
  }

  private async legacyPackages(): Promise<IndustryReleaseManifest[]> {
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const releasesResponse = await fetchWithRetry(fetchImpl, this.options.releaseApiUrl ?? industryRegistryReleaseApi, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'YenkasaBusinessSuite-PackageManager/1.0' },
    });
    if (!releasesResponse.ok) throw new Error(`GitHub release registry request failed (${releasesResponse.status}).`);
    const releases = await releasesResponse.json() as Array<{ tag_name?: string; prerelease?: boolean; assets?: Array<{ name: string; browser_download_url: string }> }>;
    const release = releases.find((item) => item.prerelease && item.tag_name?.startsWith('industry-packages-'));
    const registryAsset = release?.assets?.find((asset) => asset.name === 'industry-registry.json');
    if (!registryAsset) throw new Error('No signed industry package registry has been published yet.');
    const registryResponse = await fetchWithRetry(fetchImpl, registryAsset.browser_download_url);
    if (!registryResponse.ok) throw new Error(`Signed package registry download failed (${registryResponse.status}).`);
    const bytes = await readBoundedResponse(registryResponse, MAX_MANIFEST_BYTES);
    const registry = JSON.parse(bytes.toString('utf8')) as { schemaVersion?: number; packages?: IndustryReleaseManifest[] };
    if (registry.schemaVersion !== 1 || !Array.isArray(registry.packages)) throw new Error('Package registry format is unsupported.');
    return registry.packages.filter(manifest => this.verifyManifest(manifest) &&
      manifest.assets.some(asset => this.isCompatible(manifest, asset)) &&
      (manifest.industryId !== 'SCHOOL_MANAGEMENT' || !this.options.schoolBaseline ||
        compareVersions(manifest.version, this.options.schoolBaseline) > 0))
      .sort((a, b) => compareVersions(b.version, a.version));
  }

  async installedPackages(): Promise<Array<{ industryId: IndustryId; version: string; entryPoint: string }>> {
    try {
      const parsed = JSON.parse(await readFile(join(this.packageRoot, 'installed.json'), 'utf8')) as Array<{ industryId: IndustryId; version: string; entryPoint: string }>;
      const valid: typeof parsed = [];
      for (const item of parsed) {
        if (await this.validInstalledPackage(item.industryId, item.version, item.entryPoint)) valid.push(item);
      }
      return valid;
    } catch { return []; }
  }

  private async validInstalledPackage(industryId: IndustryId, installedVersion: string, entryPoint: string) {
    try {
      const packageName = industryId === 'SCHOOL_MANAGEMENT' ? 'school-management'
        : industryId === 'BLOCK_FACTORY_MANUFACTURING' ? 'block-factory' : industryId === 'BUILDERS_STOCK_MANAGEMENT' ? 'builders-stock' : industryId === 'BEVERAGE_WATER_MANUFACTURING' ? 'drinks-manufacturing' : null;
      if (!packageName || !isSemver(installedVersion) || !this.meetsPackageFloor(industryId, installedVersion)) return false;
      const directory = join(this.packageRoot, packageName, installedVersion);
      if (resolve(entryPoint) !== join(directory, 'index.html') ||
          await realpath(entryPoint) !== join(await realpath(this.packageRoot), packageName, installedVersion, 'index.html') ||
          !(await stat(entryPoint)).isFile()) return false;
      const descriptor = JSON.parse(await readFile(join(directory, 'industry-package.json'), 'utf8'));
      if (descriptor.industryId !== industryId || descriptor.version !== installedVersion ||
          descriptor.entryPoint !== 'index.html') return false;
      if (descriptor.minimumCoreVersion !== undefined &&
          (!isSemver(descriptor.minimumCoreVersion) || compareVersions(descriptor.minimumCoreVersion, this.options.coreVersion) > 0)) return false;
      const baseline = industryId === 'SCHOOL_MANAGEMENT' && this.options.schoolBaseline;
      if (!baseline && industryId !== 'BEVERAGE_WATER_MANUFACTURING' && !(industryId === 'BUILDERS_STOCK_MANAGEMENT' && this.options.buildersMinimumVersion)) return true;
      if (baseline && compareVersions(installedVersion, baseline) <= 0) return false;
      const manifest = JSON.parse(await readFile(join(directory, '.verified-release.json'), 'utf8')) as IndustryReleaseManifest;
      return this.verifyManifest(manifest) && manifest.industryId === industryId && manifest.version === installedVersion &&
        manifest.assets.some(asset => this.isCompatible(manifest, asset));
    } catch { return false; }
  }

  /** Only signed server metadata can authorize an executable backend. */
  private async verifiedBackend(directory: string, manifest: IndustryReleaseManifest): Promise<string | undefined> {
    const signedAsset = manifest.assets.find((asset) => this.isCompatible(manifest, asset));
    const descriptor = manifest.serverEnvelope?.manifest.backendRuntime ?? signedAsset?.backendRuntime;
    if (descriptor === undefined) return undefined;
    if (!this.verifyManifest(manifest)) throw new Error('Backend release signature verification failed.');
    if (!isBackendDescriptor(descriptor, this.options.platform, this.options.architecture)) throw new Error('Invalid backend descriptor');
    return resolveVerifiedBackend(directory, descriptor, this.options.platform, this.options.architecture);
  }

  async resolveInstalledBackend(industryId: IndustryId): Promise<string | undefined> {
    const installed = (await this.installedPackages()).find(item => item.industryId === industryId);
    if (!installed) throw new Error('Industry package is not installed.');
    const directory = dirname(installed.entryPoint);
    const manifest = JSON.parse(await readFile(join(directory, '.verified-release.json'), 'utf8')) as IndustryReleaseManifest;
    if (!this.verifyManifest(manifest) || manifest.industryId !== industryId ||
        manifest.version !== installed.version || !manifest.assets.some(asset => this.isCompatible(manifest, asset))) {
      throw new Error('Installed backend release is not verified.');
    }
    return this.verifiedBackend(directory, manifest);
  }

  private meetsPackageFloor(industryId: IndustryId, packageVersion: string): boolean {
    return industryId !== 'BUILDERS_STOCK_MANAGEMENT' || !this.options.buildersMinimumVersion || compareVersions(packageVersion, this.options.buildersMinimumVersion) >= 0;
  }

  private isCompatible(manifest: IndustryReleaseManifest, asset: IndustryReleaseAsset): boolean {
    return this.meetsPackageFloor(manifest.industryId, manifest.version) && (asset.operatingSystem === 'all' || asset.operatingSystem === this.osName()) &&
      (asset.architecture === 'all' || asset.architecture === this.archName()) &&
      compareVersions(manifest.minimumCoreVersion, this.options.coreVersion) <= 0;
  }

  async installationDetails(industryId: IndustryId) {
    const job = this.job;
    if (!job || job.manifest.industryId !== industryId) throw new Error('No selected industry package is ready for installation.');
    const filesystem = await statfs(this.packageRoot);
    const availableBytes = Number(filesystem.bavail) * Number(filesystem.bsize);
    return {
      installLocation: join(this.packageRoot, job.manifest.packageName, job.manifest.version),
      requiredBytes: job.asset.packageSizeBytes + 128 * 1024 * 1024,
      availableBytes,
    };
  }

  async rollbackInstalledPackage(industryId: IndustryId) {
    const installed = await this.installedPackages();
    const current = installed.find((item) => item.industryId === industryId);
    if (!current) throw new Error(`No installed package is registered for ${industryId}.`);
    const packageName = industryId === 'SCHOOL_MANAGEMENT' ? 'school-management' : industryId === 'BLOCK_FACTORY_MANUFACTURING' ? 'block-factory' : industryId === 'BUILDERS_STOCK_MANAGEMENT' ? 'builders-stock' : industryId === 'BEVERAGE_WATER_MANUFACTURING' ? 'drinks-manufacturing' : null;
    if (!packageName) throw new Error('Unsupported industry package');
    const packageDirectory = join(this.packageRoot, packageName);
    const previousVersions: Array<{ version: string; entryPoint: string }> = [];
    for (const version of await readdir(packageDirectory).catch(() => [])) {
      if (version === current.version || version.includes('.staging') || version.includes('.previous')) continue;
      const entryPoint = join(packageDirectory, version, 'index.html');
      if (await this.validInstalledPackage(industryId, version, entryPoint)) previousVersions.push({ version, entryPoint });
    }
    previousVersions.sort((a, b) => compareVersions(b.version, a.version));
    const previous = previousVersions.find((item) => compareVersions(item.version, current.version) < 0);
    if (!previous) throw new Error(`No compatible previous version is available for ${industryId}.`);
    const updated = [...installed.filter((item) => item.industryId !== industryId), { industryId, version: previous.version, entryPoint: previous.entryPoint }];
    const registryPath = join(this.packageRoot, 'installed.json');
    await writeFile(`${registryPath}.tmp`, JSON.stringify(updated, null, 2), { mode: 0o600 });
    await rename(`${registryPath}.tmp`, registryPath);
    return previous;
  }

  async beginDownload(industryId: IndustryId): Promise<void> {
    if (this.job && this.job.state === 'downloading') throw new Error('Another industry package download is already running.');
    const manifests = await this.availablePackages();
    const baseline = industryId === 'SCHOOL_MANAGEMENT' ? this.options.schoolBaseline : undefined;
    const installed = (await this.installedPackages()).find(item => item.industryId === industryId)?.version;
    const manifest = manifests
      .filter(item => item.industryId === industryId && item.assets.some(asset => this.isCompatible(item, asset))
        && (!baseline || compareVersions(item.version, baseline) > 0)
        && (!installed || compareVersions(item.version, installed) >= 0))
      .sort((a, b) => compareVersions(b.version, a.version))[0];
    if (!manifest) throw new Error(`No signed release is available for ${industryId}.`);
    const asset = manifest.assets.find(item => this.isCompatible(manifest, item));
    if (!asset) throw new Error(`This release does not support ${this.osName()} ${this.archName()}.`);
    if (asset.packageSizeBytes <= 0 || asset.packageSizeBytes > MAX_PACKAGE_BYTES || !/^[a-f0-9]{64}$/i.test(asset.sha256)) throw new Error('Release package size or checksum is invalid.');
    const url = new URL(asset.downloadUrl);
    const allowedHosts = this.options.allowedDownloadHosts ?? new Set([...ALLOWED_DOWNLOAD_HOSTS, new URL(SERVER_ORIGIN).hostname]);
    if ((url.protocol !== 'https:' && !(this.options.allowedDownloadHosts && url.protocol === 'http:')) || !allowedHosts.has(url.hostname)) throw new Error('Package download URL is not an approved HTTPS GitHub release URL.');
    await mkdir(this.downloadRoot, { recursive: true });
    await assertFreeDiskSpace(this.downloadRoot, asset.packageSizeBytes + 64 * 1024 * 1024);
    const filePath = join(this.downloadRoot, `${manifest.packageName}-${manifest.version}-${asset.operatingSystem}-${asset.architecture}.tar.gz.part`);
    const existingBytes = await stat(filePath).then((item) => item.size).catch(() => 0);
    if (existingBytes > asset.packageSizeBytes) await rm(filePath, { force: true });
    this.job = { manifest, asset, filePath, state: 'downloading', transferredBytes: Math.min(existingBytes, asset.packageSizeBytes) };
    this.job.promise = this.transfer(this.job);
    await this.job.promise;
  }

  async pauseDownload() {
    const job = this.job;
    if (!job || job.state !== 'downloading') return;
    job.state = 'paused';
    job.controller?.abort();
    await job.promise;
    this.emit(job);
  }

  async resumeDownload() {
    const job = this.job;
    if (!job || !['paused', 'failed'].includes(job.state)) throw new Error('There is no paused package download to resume.');
    job.state = 'downloading';
    job.error = undefined;
    job.promise = this.transfer(job);
    await job.promise;
  }

  async cancelDownload() {
    const job = this.job;
    if (!job) return;
    job.state = 'cancelled';
    job.controller?.abort();
    await job.promise;
    await rm(job.filePath, { force: true });
    this.emit(job);
    this.job = undefined;
  }

  async retryDownload() {
    const job = this.job;
    if (!job || job.state !== 'failed') throw new Error('There is no failed download to retry.');
    await this.resumeDownload();
  }

  async installDownloadedPackage(industryId: IndustryId, progress: (step: string, percent: number) => void): Promise<{ version: string; entryPoint: string }> {
    const job = this.job;
    if (!job || job.state !== 'complete' || job.manifest.industryId !== industryId) throw new Error('A completed, verified package download is required before installation.');
    const { manifest, asset, filePath } = job;
    this.assertCompatible(manifest, asset);
    progress('Checking downloaded package checksum', 10);
    const digest = await hashFile(filePath);
    if (digest.toLowerCase() !== asset.sha256.toLowerCase()) throw new Error('Package SHA-256 checksum does not match the signed release manifest.');
    if (!this.verifyManifest(manifest)) throw new Error('Package release signature verification failed.');

    const versionRoot = join(this.packageRoot, manifest.packageName, manifest.version);
    await mkdir(this.packageRoot, { recursive: true });
    await assertFreeDiskSpace(this.packageRoot, asset.packageSizeBytes + 128 * 1024 * 1024);
    const staging = `${versionRoot}.staging-${process.pid}`;
    const previous = `${versionRoot}.previous`;
    await rm(staging, { recursive: true, force: true });
    await mkdir(staging, { recursive: true });
    try {
      progress('Checking archive paths and file types', 25);
      let extractedBytes = 0;
      let entries = 0;
      await tar.t({ file: filePath, strict: true, onentry: (entry) => {
        entries += 1;
        extractedBytes += entry.size;
        if (entries > 100_000 || extractedBytes > MAX_EXTRACTED_BYTES || entry.size > 512 * 1024 * 1024) throw new Error('Package archive exceeds safe extraction limits.');
        if (!['File', 'Directory'].includes(entry.type)) throw new Error('Package archive contains an unsupported link or special file.');
        assertSafeArchivePath(entry.path);
      } });
      progress('Extracting verified package into staging', 45);
      await tar.x({ file: filePath, cwd: staging, strict: true, strip: 1, filter: (path) => { assertSafeArchivePath(path); return true; } });
      progress('Validating industry package entry point', 75);
      const stagedEntry = join(staging, manifest.entryPoint);
      const actualEntry = await stat(stagedEntry).catch(() => null);
      if (!actualEntry?.isFile()) throw new Error('Installed package is missing its declared application entry point.');
      const packageInfo = JSON.parse(await readFile(join(staging, 'industry-package.json'), 'utf8')) as { industryId?: string; version?: string; entryPoint?: string };
      if (packageInfo.industryId !== industryId || packageInfo.version !== manifest.version || packageInfo.entryPoint !== manifest.entryPoint) throw new Error('Extracted package identity does not match the signed manifest.');
      const backend = await this.verifiedBackend(staging, manifest);
      if (manifest.industryId === 'BEVERAGE_WATER_MANUFACTURING' && !backend) throw new Error('Signed Beverage backend is required.');
      await writeFile(join(staging, '.verified-release.json'), JSON.stringify(manifest), { mode: 0o600 });
      await mkdir(dirname(versionRoot), { recursive: true });
      await rm(previous, { recursive: true, force: true });
      const current = await stat(versionRoot).catch(() => null);
      if (current) await rename(versionRoot, previous);
      await rename(staging, versionRoot);
      const registryPath = join(this.packageRoot, 'installed.json');
      const installed = await this.installedPackages();
      const updated = [...installed.filter((item) => item.industryId !== industryId), { industryId, version: manifest.version, entryPoint: join(versionRoot, manifest.entryPoint) }];
      await writeFile(`${registryPath}.tmp`, JSON.stringify(updated, null, 2), { mode: 0o600 });
      await rename(`${registryPath}.tmp`, registryPath);
      progress('Registering installed industry package', 100);
      await rm(previous, { recursive: true, force: true });
      await rm(filePath, { force: true });
      return { version: manifest.version, entryPoint: join(versionRoot, manifest.entryPoint) };
    } catch (error) {
      await rm(staging, { recursive: true, force: true });
      const current = await stat(versionRoot).catch(() => null);
      const old = await stat(previous).catch(() => null);
      if (!current && old) await rename(previous, versionRoot).catch(() => undefined);
      throw error;
    }
  }

  private async transfer(job: DownloadJob) {
    job.controller = new AbortController();
    try {
      let offset = await stat(job.filePath).then((item) => item.size).catch(() => 0);
      if (offset >= job.asset.packageSizeBytes) { offset = 0; await rm(job.filePath, { force: true }); }
      const response = await (this.options.fetchImpl ?? fetch)(job.asset.downloadUrl, {
        headers: { ...(offset ? { Range: `bytes=${offset}-` } : {}), 'User-Agent': 'YenkasaBusinessSuite-PackageManager/1.0' },
        redirect: job.manifest.serverEnvelope ? 'error' : 'follow', signal: job.controller.signal,
      });
      const finalUrl = new URL(response.url || job.asset.downloadUrl);
      const allowedHosts = this.options.allowedDownloadHosts ?? new Set([...ALLOWED_DOWNLOAD_HOSTS, new URL(SERVER_ORIGIN).hostname]);
      if ((finalUrl.protocol !== 'https:' && !(this.options.allowedDownloadHosts && finalUrl.protocol === 'http:')) || !allowedHosts.has(finalUrl.hostname)) throw new Error('Package download redirected to an untrusted host.');
      if (offset && response.status === 200) { offset = 0; await rm(job.filePath, { force: true }); }
      else if (offset && response.status !== 206) throw new Error(`The release server rejected download resume (${response.status}).`);
      else if (!offset && !response.ok) throw new Error(`Package download failed (${response.status}).`);
      if (offset && response.status === 206 && !response.headers.get('content-range')?.startsWith(`bytes ${offset}-`)) throw new Error('The release server returned an invalid byte range for download resume.');
      if (!response.body) throw new Error('Package download returned an empty response stream.');
      const output = await open(job.filePath, offset ? 'a' : 'w', 0o600);
      const reader = response.body.getReader();
      let transferred = offset;
      let lastByteCount = transferred;
      let lastSample = Date.now();
      this.emit(job, transferred);
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          transferred += value.byteLength;
          if (transferred > job.asset.packageSizeBytes) throw new Error('Download exceeded the signed package size.');
          await output.write(value);
          const now = Date.now();
          if (now - lastSample >= 500) {
            job.transferredBytes = transferred;
            const speed = (transferred - lastByteCount) / ((now - lastSample) / 1000);
            this.emit(job, transferred, speed);
            lastByteCount = transferred;
            lastSample = now;
          }
        }
        await output.sync();
      } catch (error) {
        throw error;
      } finally {
        await output.close();
      }
      if (transferred !== job.asset.packageSizeBytes) throw new Error(`Downloaded ${transferred} bytes; signed manifest expects ${job.asset.packageSizeBytes}.`);
      if ((await hashFile(job.filePath)).toLowerCase() !== job.asset.sha256.toLowerCase()) throw new Error('Downloaded package checksum does not match the signed manifest.');
      job.transferredBytes = transferred;
      job.state = 'complete';
      this.emit(job, transferred);
    } catch (error) {
      if (job.state === 'paused' || job.state === 'cancelled') return;
      job.state = 'failed';
      job.error = error instanceof Error ? error.message : 'Package download failed.';
      this.emit(job);
    } finally { job.controller = undefined; }
  }

  private verifyManifest(manifest: IndustryReleaseManifest) {
    if (manifest?.serverEnvelope) {
      const expected = serverManifest(manifest.serverEnvelope, manifest.industryId, this.options.stagingPublicKey);
      return expected !== null && canonicalIndustryJson(expected) === canonicalIndustryJson(manifest);
    }
    if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.assets) || !manifest.signature?.value) return false;
    const expectedPackage = manifest.industryId === 'SCHOOL_MANAGEMENT' ? 'school-management'
      : manifest.industryId === 'BLOCK_FACTORY_MANUFACTURING' ? 'block-factory' : manifest.industryId === 'BUILDERS_STOCK_MANAGEMENT' ? 'builders-stock'
        : manifest.industryId === 'BEVERAGE_WATER_MANUFACTURING' ? 'drinks-manufacturing' : null;
    if (!expectedPackage || manifest.packageName !== expectedPackage || !isSemver(manifest.version)
      || !isSemver(manifest.minimumCoreVersion) || manifest.entryPoint !== 'index.html'
      || typeof manifest.backendEntryPoint !== 'string' || manifest.backendEntryPoint.length > 200) return false;
    if (manifest.assets.some((asset) => !asset || !Number.isSafeInteger(asset.packageSizeBytes)
      || asset.packageSizeBytes <= 0 || asset.packageSizeBytes > MAX_PACKAGE_BYTES
      || !/^[a-f0-9]{64}$/i.test(asset.sha256) || asset.archiveFormat !== 'tar.gz')) return false;
    if (manifest.industryId === 'BEVERAGE_WATER_MANUFACTURING' && manifest.assets.some((asset) => {
      const platform = asset.operatingSystem === 'windows' ? 'win32' : asset.operatingSystem === 'macos' ? 'darwin' : '';
      return !asset.backendRuntime || !isBackendDescriptor(asset.backendRuntime, platform, asset.architecture);
    })) return false;
    const publicKey = (this.options.trustedKeys ?? trustedIndustrySigningKeys)[manifest.signature.keyId];
    if (!publicKey || manifest.signature.algorithm !== 'Ed25519') return false;
    const payload = { ...manifest } as Record<string, unknown>;
    delete payload.signature;
    try { return verifySignature(null, Buffer.from(canonicalIndustryJson(payload)), publicKey, Buffer.from(manifest.signature.value, 'base64')); }
    catch { return false; }
  }

  private assertCompatible(manifest: IndustryReleaseManifest, asset: IndustryReleaseAsset) {
    if (!this.meetsPackageFloor(manifest.industryId, manifest.version)) throw new Error('This package predates the database navigation fix.');
    if ((asset.operatingSystem !== 'all' && asset.operatingSystem !== this.osName()) || (asset.architecture !== 'all' && asset.architecture !== this.archName())) throw new Error('Industry package is incompatible with this operating system or CPU architecture.');
    if (compareVersions(manifest.minimumCoreVersion, this.options.coreVersion) > 0) throw new Error(`This package requires core version ${manifest.minimumCoreVersion} or newer.`);
  }

  private osName(): 'windows' | 'macos' { return this.options.platform === 'win32' ? 'windows' : 'macos'; }
  private archName(): 'x64' | 'arm64' { return this.options.architecture === 'arm64' ? 'arm64' : 'x64'; }
  private emit(job: DownloadJob, transferred = job.transferredBytes, bytesPerSecond: number | null = null) {
    const totalBytes = job.asset.packageSizeBytes;
    this.options.onProgress({ industryId: job.manifest.industryId, state: job.state, percent: totalBytes ? Math.floor(transferred * 100 / totalBytes) : 0, transferredBytes: transferred, totalBytes, bytesPerSecond, secondsRemaining: bytesPerSecond && bytesPerSecond > 0 ? Math.ceil((totalBytes - transferred) / bytesPerSecond) : null, ...(job.error ? { error: job.error } : {}) });
  }
}

async function fetchWithRetry(fetchImpl: typeof fetch, url: string, init: RequestInit = {}, attempts = 4): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(20_000) });
    } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts) await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
  const cause = lastError instanceof Error && 'cause' in lastError ? (lastError as Error & { cause?: { code?: string } }).cause : undefined;
  throw new Error(`Could not reach the industry package registry after ${attempts} attempts${cause?.code ? ` (${cause.code})` : ''}. Check the internet connection and retry.`);
}

export function canonicalIndustryJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalIndustryJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => `${JSON.stringify(key)}:${canonicalIndustryJson(item)}`).join(',')}}`;
  return JSON.stringify(value);
}

async function readBoundedResponse(response: Response, maxBytes: number) {
  const declaredSize = Number(response.headers.get('content-length') ?? 0);
  if (declaredSize > maxBytes) throw new Error('Package registry exceeds the allowed size.');
  if (!response.body) throw new Error('Package registry response is empty.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBytes) { await reader.cancel(); throw new Error('Package registry exceeds the allowed size.'); }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), length);
}

function assertSafeArchivePath(value: string) {
  const normalized = value.replaceAll('\\', '/');
  if (!normalized || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized) || normalized.split('/').some((part) => part === '..' || part === '.')) throw new Error('Package archive contains an unsafe path.');
  const root = resolve('/industry-package-root');
  const target = resolve(root, normalized);
  const rel = relative(root, target);
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error('Package archive path escapes its extraction directory.');
}

async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

async function assertFreeDiskSpace(path: string, requiredBytes: number) {
  const capacity = await statfs(path);
  const availableBytes = Number(capacity.bavail) * Number(capacity.bsize);
  if (availableBytes < requiredBytes) throw new Error(`Insufficient disk space: ${requiredBytes} bytes required, ${availableBytes} bytes available.`);
}

function compareVersions(required: string, current: string) {
  const left = version(required);
  const right = version(current);
  return left && right ? compare(left, right) : 0;
}

function isSemver(value: string) {
  return /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(value);
}
