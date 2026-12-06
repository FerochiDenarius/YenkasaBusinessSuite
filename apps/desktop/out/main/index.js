import { app, ipcMain, BrowserWindow, safeStorage, dialog, Menu, net } from "electron";
import { execFileSync, spawn } from "node:child_process";
import { createReadStream, mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { readFile, realpath, stat, statfs, readdir, writeFile, rename, mkdir, rm, open, lstat, chmod } from "node:fs/promises";
import { createServer } from "node:net";
import { join, resolve, dirname, relative, sep, isAbsolute } from "node:path";
import { verify, createHash, createPublicKey, randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import * as tar from "tar";
import updater from "electron-updater";
import __cjs_mod__ from "node:module";
const __filename = import.meta.filename;
const __dirname = import.meta.dirname;
const require2 = __cjs_mod__.createRequire(import.meta.url);
function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((key2) => JSON.stringify(key2) + ":" + canonicalJson(value[key2])).join(",") + "}";
  }
  return JSON.stringify(value);
}
const sha256 = /^[a-f0-9]{64}$/;
function version(value) {
  if (typeof value !== "string" || value.length > 100) return null;
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(value);
  if (!match) return null;
  const preview = match[4]?.split(".") ?? [];
  if (preview.some((part) => /^0\d+$/.test(part))) return null;
  return { core: match.slice(1, 4).map(BigInt), preview };
}
function compare(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a.core[i] !== b.core[i]) return a.core[i] > b.core[i] ? 1 : -1;
  }
  if (!a.preview.length || !b.preview.length) return Math.sign(b.preview.length - a.preview.length);
  for (let i = 0; i < Math.min(a.preview.length, b.preview.length); i++) {
    const x = a.preview[i], y = b.preview[i];
    if (x === y) continue;
    if (/^\d+$/.test(x)) return /^\d+$/.test(y) && BigInt(x) > BigInt(y) ? 1 : -1;
    return /^\d+$/.test(y) || x > y ? 1 : -1;
  }
  return Math.sign(a.preview.length - b.preview.length);
}
const industryRegistryReleaseApi = "https://api.github.com/repos/FerochiDenarius/YenkasaBusinessSuite/releases?per_page=30";
const trustedIndustrySigningKeys = {
  // The matching private key is held outside the repository and must be
  // configured as the INDUSTRY_SIGNING_PRIVATE_KEY GitHub Actions secret.
  "yenkasa-industry-2026-01": `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAnj1cc6tc89f0hRj8HV7gw5Yj24dezgBzWCmjknDUclE=
-----END PUBLIC KEY-----
`
};
const industryPackageCatalog = [
  {
    industryId: "SCHOOL_MANAGEMENT",
    packageName: "school-management",
    packageVersion: "0.1.1",
    minimumCoreVersion: "0.1.1",
    supportedOperatingSystems: ["windows", "macos"],
    downloadUrl: null,
    packageSizeBytes: null,
    sha256: null,
    signature: { algorithm: "Ed25519", value: null, publicKeyId: null },
    requiredDependencies: ["yenkasa-core-auth", "local-sqlite-api", "sync-outbox"],
    databaseMigrationVersion: "0008_school_management_setup",
    frontendEntryPoint: "apps/desktop/src/industries/school-management/index.ts",
    backendEntryPoint: "services/local-api/app/main.py",
    localDevelopmentSource: "apps/desktop/src/industries/school-management",
    releaseStatus: "LOCAL_SOURCE"
  },
  {
    industryId: "BLOCK_FACTORY_MANUFACTURING",
    packageName: "block-factory",
    packageVersion: "0.1.1",
    minimumCoreVersion: "0.1.1",
    supportedOperatingSystems: ["windows", "macos"],
    downloadUrl: null,
    packageSizeBytes: null,
    sha256: null,
    signature: { algorithm: "Ed25519", value: null, publicKeyId: null },
    requiredDependencies: ["yenkasa-core-auth", "local-sqlite-api", "sync-outbox"],
    databaseMigrationVersion: "0007_manufacturing_engine",
    frontendEntryPoint: "apps/desktop/src/renderer/Dashboard.tsx",
    backendEntryPoint: "services/local-api/app/main.py",
    localDevelopmentSource: "apps/desktop/src/renderer",
    releaseStatus: "LOCAL_SOURCE"
  },
  {
    industryId: "AGRICULTURE_FARMING_STOCK",
    packageName: "farm-management",
    packageVersion: "0.1.1",
    minimumCoreVersion: "0.1.1",
    supportedOperatingSystems: ["windows", "macos"],
    downloadUrl: null,
    packageSizeBytes: null,
    sha256: null,
    signature: { algorithm: "Ed25519", value: null, publicKeyId: null },
    requiredDependencies: [],
    databaseMigrationVersion: "",
    frontendEntryPoint: "",
    backendEntryPoint: "",
    localDevelopmentSource: null,
    releaseStatus: "COMING_SOON"
  },
  {
    industryId: "BEVERAGE_WATER_MANUFACTURING",
    packageName: "drinks-manufacturing",
    packageVersion: "0.1.1",
    minimumCoreVersion: "0.1.1",
    supportedOperatingSystems: ["windows", "macos"],
    downloadUrl: null,
    packageSizeBytes: null,
    sha256: null,
    signature: { algorithm: "Ed25519", value: null, publicKeyId: null },
    requiredDependencies: [],
    databaseMigrationVersion: "",
    frontendEntryPoint: "",
    backendEntryPoint: "",
    localDevelopmentSource: null,
    releaseStatus: "COMING_SOON"
  }
];
const MAX_MANIFEST_BYTES = 1024 * 1024;
const MAX_PACKAGE_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_EXTRACTED_BYTES = 3 * 1024 * 1024 * 1024;
const ALLOWED_DOWNLOAD_HOSTS = /* @__PURE__ */ new Set(["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"]);
class IndustryPackageManager {
  constructor(options) {
    this.options = options;
    this.packageRoot = join(options.rootPath, "industry-packages");
    this.downloadRoot = join(this.packageRoot, "downloads");
  }
  job;
  packageRoot;
  downloadRoot;
  async availablePackages() {
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const releasesResponse = await fetchWithRetry(fetchImpl, this.options.releaseApiUrl ?? industryRegistryReleaseApi, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "YenkasaBusinessSuite-PackageManager/1.0" }
    });
    if (!releasesResponse.ok) throw new Error(`GitHub release registry request failed (${releasesResponse.status}).`);
    const releases = await releasesResponse.json();
    const release = releases.find((item) => item.prerelease && item.tag_name?.startsWith("industry-packages-"));
    const registryAsset = release?.assets?.find((asset) => asset.name === "industry-registry.json");
    if (!registryAsset) throw new Error("No signed industry package registry has been published yet.");
    const registryResponse = await fetchWithRetry(fetchImpl, registryAsset.browser_download_url);
    if (!registryResponse.ok) throw new Error(`Signed package registry download failed (${registryResponse.status}).`);
    const bytes = await readBoundedResponse(registryResponse, MAX_MANIFEST_BYTES);
    const registry = JSON.parse(bytes.toString("utf8"));
    if (registry.schemaVersion !== 1 || !Array.isArray(registry.packages)) throw new Error("Package registry format is unsupported.");
    return registry.packages.filter((manifest) => this.verifyManifest(manifest) && manifest.assets.some((asset) => this.isCompatible(manifest, asset)) && (manifest.industryId !== "SCHOOL_MANAGEMENT" || !this.options.schoolBaseline || compareVersions(manifest.version, this.options.schoolBaseline) > 0)).sort((a, b) => compareVersions(b.version, a.version));
  }
  async installedPackages() {
    try {
      const parsed = JSON.parse(await readFile(join(this.packageRoot, "installed.json"), "utf8"));
      const valid = [];
      for (const item of parsed) {
        if (await this.validInstalledPackage(item.industryId, item.version, item.entryPoint)) valid.push(item);
      }
      return valid;
    } catch {
      return [];
    }
  }
  async validInstalledPackage(industryId, installedVersion, entryPoint) {
    try {
      const packageName = industryId === "SCHOOL_MANAGEMENT" ? "school-management" : industryId === "BLOCK_FACTORY_MANUFACTURING" ? "block-factory" : null;
      if (!packageName || !isSemver(installedVersion)) return false;
      const directory = join(this.packageRoot, packageName, installedVersion);
      if (resolve(entryPoint) !== join(directory, "index.html") || await realpath(entryPoint) !== join(await realpath(this.packageRoot), packageName, installedVersion, "index.html") || !(await stat(entryPoint)).isFile()) return false;
      const descriptor = JSON.parse(await readFile(join(directory, "industry-package.json"), "utf8"));
      if (descriptor.industryId !== industryId || descriptor.version !== installedVersion || descriptor.entryPoint !== "index.html") return false;
      if (descriptor.minimumCoreVersion !== void 0 && (!isSemver(descriptor.minimumCoreVersion) || compareVersions(descriptor.minimumCoreVersion, this.options.coreVersion) > 0)) return false;
      const baseline = industryId === "SCHOOL_MANAGEMENT" && this.options.schoolBaseline;
      if (!baseline) return true;
      if (compareVersions(installedVersion, baseline) <= 0) return false;
      const manifest = JSON.parse(await readFile(join(directory, ".verified-release.json"), "utf8"));
      return this.verifyManifest(manifest) && manifest.industryId === industryId && manifest.version === installedVersion && manifest.assets.some((asset) => this.isCompatible(manifest, asset));
    } catch {
      return false;
    }
  }
  isCompatible(manifest, asset) {
    return (asset.operatingSystem === "all" || asset.operatingSystem === this.osName()) && (asset.architecture === "all" || asset.architecture === this.archName()) && compareVersions(manifest.minimumCoreVersion, this.options.coreVersion) <= 0;
  }
  async installationDetails(industryId) {
    const job = this.job;
    if (!job || job.manifest.industryId !== industryId) throw new Error("No selected industry package is ready for installation.");
    const filesystem = await statfs(this.packageRoot);
    const availableBytes = Number(filesystem.bavail) * Number(filesystem.bsize);
    return {
      installLocation: join(this.packageRoot, job.manifest.packageName, job.manifest.version),
      requiredBytes: job.asset.packageSizeBytes + 128 * 1024 * 1024,
      availableBytes
    };
  }
  async rollbackInstalledPackage(industryId) {
    const installed = await this.installedPackages();
    const current = installed.find((item) => item.industryId === industryId);
    if (!current) throw new Error(`No installed package is registered for ${industryId}.`);
    const packageName = industryId === "SCHOOL_MANAGEMENT" ? "school-management" : "block-factory";
    const packageDirectory = join(this.packageRoot, packageName);
    const previousVersions = [];
    for (const version2 of await readdir(packageDirectory).catch(() => [])) {
      if (version2 === current.version || version2.includes(".staging") || version2.includes(".previous")) continue;
      const entryPoint = join(packageDirectory, version2, "index.html");
      if (await this.validInstalledPackage(industryId, version2, entryPoint)) previousVersions.push({ version: version2, entryPoint });
    }
    previousVersions.sort((a, b) => compareVersions(b.version, a.version));
    const previous = previousVersions.find((item) => compareVersions(item.version, current.version) < 0);
    if (!previous) throw new Error(`No compatible previous version is available for ${industryId}.`);
    const updated = [...installed.filter((item) => item.industryId !== industryId), { industryId, version: previous.version, entryPoint: previous.entryPoint }];
    const registryPath = join(this.packageRoot, "installed.json");
    await writeFile(`${registryPath}.tmp`, JSON.stringify(updated, null, 2), { mode: 384 });
    await rename(`${registryPath}.tmp`, registryPath);
    return previous;
  }
  async beginDownload(industryId) {
    if (this.job && this.job.state === "downloading") throw new Error("Another industry package download is already running.");
    const manifests = await this.availablePackages();
    const baseline = industryId === "SCHOOL_MANAGEMENT" ? this.options.schoolBaseline : void 0;
    const installed = (await this.installedPackages()).find((item) => item.industryId === industryId)?.version;
    const manifest = manifests.filter((item) => item.industryId === industryId && item.assets.some((asset2) => this.isCompatible(item, asset2)) && (!baseline || compareVersions(item.version, baseline) > 0) && (!installed || compareVersions(item.version, installed) >= 0)).sort((a, b) => compareVersions(b.version, a.version))[0];
    if (!manifest) throw new Error(`No signed release is available for ${industryId}.`);
    const asset = manifest.assets.find((item) => this.isCompatible(manifest, item));
    if (!asset) throw new Error(`This release does not support ${this.osName()} ${this.archName()}.`);
    if (asset.packageSizeBytes <= 0 || asset.packageSizeBytes > MAX_PACKAGE_BYTES || !/^[a-f0-9]{64}$/i.test(asset.sha256)) throw new Error("Release package size or checksum is invalid.");
    const url = new URL(asset.downloadUrl);
    const allowedHosts = this.options.allowedDownloadHosts ?? ALLOWED_DOWNLOAD_HOSTS;
    if (url.protocol !== "https:" && !(this.options.allowedDownloadHosts && url.protocol === "http:") || !allowedHosts.has(url.hostname)) throw new Error("Package download URL is not an approved HTTPS GitHub release URL.");
    await mkdir(this.downloadRoot, { recursive: true });
    await assertFreeDiskSpace(this.downloadRoot, asset.packageSizeBytes + 64 * 1024 * 1024);
    const filePath = join(this.downloadRoot, `${manifest.packageName}-${manifest.version}-${asset.operatingSystem}-${asset.architecture}.tar.gz.part`);
    const existingBytes = await stat(filePath).then((item) => item.size).catch(() => 0);
    if (existingBytes > asset.packageSizeBytes) await rm(filePath, { force: true });
    this.job = { manifest, asset, filePath, state: "downloading", transferredBytes: Math.min(existingBytes, asset.packageSizeBytes) };
    this.job.promise = this.transfer(this.job);
    await this.job.promise;
  }
  async pauseDownload() {
    const job = this.job;
    if (!job || job.state !== "downloading") return;
    job.state = "paused";
    job.controller?.abort();
    await job.promise;
    this.emit(job);
  }
  async resumeDownload() {
    const job = this.job;
    if (!job || !["paused", "failed"].includes(job.state)) throw new Error("There is no paused package download to resume.");
    job.state = "downloading";
    job.error = void 0;
    job.promise = this.transfer(job);
    await job.promise;
  }
  async cancelDownload() {
    const job = this.job;
    if (!job) return;
    job.state = "cancelled";
    job.controller?.abort();
    await job.promise;
    await rm(job.filePath, { force: true });
    this.emit(job);
    this.job = void 0;
  }
  async retryDownload() {
    const job = this.job;
    if (!job || job.state !== "failed") throw new Error("There is no failed download to retry.");
    await this.resumeDownload();
  }
  async installDownloadedPackage(industryId, progress) {
    const job = this.job;
    if (!job || job.state !== "complete" || job.manifest.industryId !== industryId) throw new Error("A completed, verified package download is required before installation.");
    const { manifest, asset, filePath } = job;
    this.assertCompatible(manifest, asset);
    progress("Checking downloaded package checksum", 10);
    const digest = await hashFile(filePath);
    if (digest.toLowerCase() !== asset.sha256.toLowerCase()) throw new Error("Package SHA-256 checksum does not match the signed release manifest.");
    if (!this.verifyManifest(manifest)) throw new Error("Package release signature verification failed.");
    const versionRoot = join(this.packageRoot, manifest.packageName, manifest.version);
    await mkdir(this.packageRoot, { recursive: true });
    await assertFreeDiskSpace(this.packageRoot, asset.packageSizeBytes + 128 * 1024 * 1024);
    const staging = `${versionRoot}.staging-${process.pid}`;
    const previous = `${versionRoot}.previous`;
    await rm(staging, { recursive: true, force: true });
    await mkdir(staging, { recursive: true });
    try {
      progress("Checking archive paths and file types", 25);
      let extractedBytes = 0;
      let entries = 0;
      await tar.t({ file: filePath, strict: true, onentry: (entry) => {
        entries += 1;
        extractedBytes += entry.size;
        if (entries > 1e5 || extractedBytes > MAX_EXTRACTED_BYTES || entry.size > 512 * 1024 * 1024) throw new Error("Package archive exceeds safe extraction limits.");
        if (!["File", "Directory"].includes(entry.type)) throw new Error("Package archive contains an unsupported link or special file.");
        assertSafeArchivePath(entry.path);
      } });
      progress("Extracting verified package into staging", 45);
      await tar.x({ file: filePath, cwd: staging, strict: true, strip: 1, filter: (path) => {
        assertSafeArchivePath(path);
        return true;
      } });
      progress("Validating industry package entry point", 75);
      const stagedEntry = join(staging, manifest.entryPoint);
      const actualEntry = await stat(stagedEntry).catch(() => null);
      if (!actualEntry?.isFile()) throw new Error("Installed package is missing its declared application entry point.");
      const packageInfo = JSON.parse(await readFile(join(staging, "industry-package.json"), "utf8"));
      if (packageInfo.industryId !== industryId || packageInfo.version !== manifest.version || packageInfo.entryPoint !== manifest.entryPoint) throw new Error("Extracted package identity does not match the signed manifest.");
      await writeFile(join(staging, ".verified-release.json"), JSON.stringify(manifest), { mode: 384 });
      await mkdir(dirname(versionRoot), { recursive: true });
      await rm(previous, { recursive: true, force: true });
      const current = await stat(versionRoot).catch(() => null);
      if (current) await rename(versionRoot, previous);
      await rename(staging, versionRoot);
      const registryPath = join(this.packageRoot, "installed.json");
      const installed = await this.installedPackages();
      const updated = [...installed.filter((item) => item.industryId !== industryId), { industryId, version: manifest.version, entryPoint: join(versionRoot, manifest.entryPoint) }];
      await writeFile(`${registryPath}.tmp`, JSON.stringify(updated, null, 2), { mode: 384 });
      await rename(`${registryPath}.tmp`, registryPath);
      progress("Registering installed industry package", 100);
      await rm(previous, { recursive: true, force: true });
      await rm(filePath, { force: true });
      return { version: manifest.version, entryPoint: join(versionRoot, manifest.entryPoint) };
    } catch (error) {
      await rm(staging, { recursive: true, force: true });
      const current = await stat(versionRoot).catch(() => null);
      const old = await stat(previous).catch(() => null);
      if (!current && old) await rename(previous, versionRoot).catch(() => void 0);
      throw error;
    }
  }
  async transfer(job) {
    job.controller = new AbortController();
    try {
      let offset = await stat(job.filePath).then((item) => item.size).catch(() => 0);
      if (offset >= job.asset.packageSizeBytes) {
        offset = 0;
        await rm(job.filePath, { force: true });
      }
      const response = await (this.options.fetchImpl ?? fetch)(job.asset.downloadUrl, {
        headers: { ...offset ? { Range: `bytes=${offset}-` } : {}, "User-Agent": "YenkasaBusinessSuite-PackageManager/1.0" },
        redirect: "follow",
        signal: job.controller.signal
      });
      const finalUrl = new URL(response.url || job.asset.downloadUrl);
      const allowedHosts = this.options.allowedDownloadHosts ?? ALLOWED_DOWNLOAD_HOSTS;
      if (finalUrl.protocol !== "https:" && !(this.options.allowedDownloadHosts && finalUrl.protocol === "http:") || !allowedHosts.has(finalUrl.hostname)) throw new Error("Package download redirected to an untrusted host.");
      if (offset && response.status === 200) {
        offset = 0;
        await rm(job.filePath, { force: true });
      } else if (offset && response.status !== 206) throw new Error(`The release server rejected download resume (${response.status}).`);
      else if (!offset && !response.ok) throw new Error(`Package download failed (${response.status}).`);
      if (offset && response.status === 206 && !response.headers.get("content-range")?.startsWith(`bytes ${offset}-`)) throw new Error("The release server returned an invalid byte range for download resume.");
      if (!response.body) throw new Error("Package download returned an empty response stream.");
      const output = await open(job.filePath, offset ? "a" : "w", 384);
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
          if (transferred > job.asset.packageSizeBytes) throw new Error("Download exceeded the signed package size.");
          await output.write(value);
          const now = Date.now();
          if (now - lastSample >= 500) {
            job.transferredBytes = transferred;
            const speed = (transferred - lastByteCount) / ((now - lastSample) / 1e3);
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
      if ((await hashFile(job.filePath)).toLowerCase() !== job.asset.sha256.toLowerCase()) throw new Error("Downloaded package checksum does not match the signed manifest.");
      job.transferredBytes = transferred;
      job.state = "complete";
      this.emit(job, transferred);
    } catch (error) {
      if (job.state === "paused" || job.state === "cancelled") return;
      job.state = "failed";
      job.error = error instanceof Error ? error.message : "Package download failed.";
      this.emit(job);
    } finally {
      job.controller = void 0;
    }
  }
  verifyManifest(manifest) {
    if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.assets) || !manifest.signature?.value) return false;
    const expectedPackage = manifest.industryId === "SCHOOL_MANAGEMENT" ? "school-management" : manifest.industryId === "BLOCK_FACTORY_MANUFACTURING" ? "block-factory" : null;
    if (!expectedPackage || manifest.packageName !== expectedPackage || !isSemver(manifest.version) || !isSemver(manifest.minimumCoreVersion) || manifest.entryPoint !== "index.html" || typeof manifest.backendEntryPoint !== "string" || manifest.backendEntryPoint.length > 200) return false;
    if (manifest.assets.some((asset) => !asset || !Number.isSafeInteger(asset.packageSizeBytes) || asset.packageSizeBytes <= 0 || asset.packageSizeBytes > MAX_PACKAGE_BYTES || !/^[a-f0-9]{64}$/i.test(asset.sha256) || asset.archiveFormat !== "tar.gz")) return false;
    const publicKey = (this.options.trustedKeys ?? trustedIndustrySigningKeys)[manifest.signature.keyId];
    if (!publicKey || manifest.signature.algorithm !== "Ed25519") return false;
    const payload = { ...manifest };
    delete payload.signature;
    try {
      return verify(null, Buffer.from(canonicalIndustryJson(payload)), publicKey, Buffer.from(manifest.signature.value, "base64"));
    } catch {
      return false;
    }
  }
  assertCompatible(manifest, asset) {
    if (asset.operatingSystem !== "all" && asset.operatingSystem !== this.osName() || asset.architecture !== "all" && asset.architecture !== this.archName()) throw new Error("Industry package is incompatible with this operating system or CPU architecture.");
    if (compareVersions(manifest.minimumCoreVersion, this.options.coreVersion) > 0) throw new Error(`This package requires core version ${manifest.minimumCoreVersion} or newer.`);
  }
  osName() {
    return this.options.platform === "win32" ? "windows" : "macos";
  }
  archName() {
    return this.options.architecture === "arm64" ? "arm64" : "x64";
  }
  emit(job, transferred = job.transferredBytes, bytesPerSecond = null) {
    const totalBytes = job.asset.packageSizeBytes;
    this.options.onProgress({ industryId: job.manifest.industryId, state: job.state, percent: totalBytes ? Math.floor(transferred * 100 / totalBytes) : 0, transferredBytes: transferred, totalBytes, bytesPerSecond, secondsRemaining: bytesPerSecond && bytesPerSecond > 0 ? Math.ceil((totalBytes - transferred) / bytesPerSecond) : null, ...job.error ? { error: job.error } : {} });
  }
}
async function fetchWithRetry(fetchImpl, url, init = {}, attempts = 4) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(2e4) });
    } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts) await new Promise((resolve2) => setTimeout(resolve2, 500 * 2 ** attempt));
    }
  }
  const cause = lastError instanceof Error && "cause" in lastError ? lastError.cause : void 0;
  throw new Error(`Could not reach the industry package registry after ${attempts} attempts${cause?.code ? ` (${cause.code})` : ""}. Check the internet connection and retry.`);
}
function canonicalIndustryJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalIndustryJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key2, item]) => `${JSON.stringify(key2)}:${canonicalIndustryJson(item)}`).join(",")}}`;
  return JSON.stringify(value);
}
async function readBoundedResponse(response, maxBytes) {
  const declaredSize = Number(response.headers.get("content-length") ?? 0);
  if (declaredSize > maxBytes) throw new Error("Package registry exceeds the allowed size.");
  if (!response.body) throw new Error("Package registry response is empty.");
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      throw new Error("Package registry exceeds the allowed size.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), length);
}
function assertSafeArchivePath(value) {
  const normalized = value.replaceAll("\\", "/");
  if (!normalized || normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized) || normalized.split("/").some((part) => part === ".." || part === ".")) throw new Error("Package archive contains an unsafe path.");
  const root = resolve("/industry-package-root");
  const target = resolve(root, normalized);
  const rel = relative(root, target);
  if (!rel || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error("Package archive path escapes its extraction directory.");
}
async function hashFile(path) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}
async function assertFreeDiskSpace(path, requiredBytes) {
  const capacity = await statfs(path);
  const availableBytes = Number(capacity.bavail) * Number(capacity.bsize);
  if (availableBytes < requiredBytes) throw new Error(`Insufficient disk space: ${requiredBytes} bytes required, ${availableBytes} bytes available.`);
}
function compareVersions(required, current) {
  const left = version(required);
  const right = version(current);
  return left && right ? compare(left, right) : 0;
}
function isSemver(value) {
  return /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(value);
}
const UPDATE_FEED_URL = "https://yenkasa-update-server-staging.enkasa-ontrol-enter.workers.dev/v1/electron-updater/windows/x64/";
const apiBase = "https://yenkasa-update-server-staging.enkasa-ontrol-enter.workers.dev";
const keyId = "yenkasa-staging-2026-12-r2";
const sha512Base64 = /^[A-Za-z0-9+/]{86}==$/;
const key = createPublicKey({
  key: Buffer.from("MCowBQYDK2VwAyEAN3+I57MGlCEHv5rcfTItu8cBy/DqhepyVg/+m/qfMSQ=", "base64"),
  type: "spki",
  format: "der"
});
async function checkUpdate(current) {
  const url = new URL("/v1/check", apiBase);
  url.search = new URLSearchParams({ application: "business-suite", version: current, channel: "beta", os: "windows", arch: "x64" }).toString();
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15e3) });
  if (!response.ok) throw new Error("Could not reach the update service.");
  const body = await response.json();
  const { update } = body;
  if (update === null) return null;
  const { manifest: m, signature: s } = update;
  if (!m || s?.algorithm !== "Ed25519" || s.keyId !== keyId || typeof s.value !== "string" || !verify(null, Buffer.from(canonicalJson(m)), key, Buffer.from(s.value, "base64"))) {
    throw new Error("The release signature could not be verified.");
  }
  const installed = version(current);
  const next = version(m.version);
  if (m.schemaVersion !== 1 || m.environment !== "staging" || m.application !== "business-suite" || m.industry !== "" || m.os !== "windows" || m.arch !== "x64" || m.channel !== "beta" || !installed || !next || compare(next, installed) <= 0 || !/^[a-f0-9]{32}$/.test(m.id) || !sha256.test(m.sha256) || !sha512Base64.test(m.sha512) || Buffer.from(m.sha512, "base64").toString("base64") !== m.sha512 || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,135}\.exe$/i.test(m.filename) || !Number.isSafeInteger(m.size) || m.size < 1 || m.size > 512 * 1024 * 1024 || typeof m.notes !== "string" || m.notes.length > 2e4) {
    throw new Error("The signed release is incompatible with this installation.");
  }
  return m;
}
function assertFeedMatches(release, info) {
  if (info.version !== release.version) {
    throw new Error("The authenticated release does not match the Electron Updater feed version.");
  }
  const installer = info.files.find((file) => /\.exe$/i.test(String(file.url)));
  if (!installer || installer.sha512 !== release.sha512 || installer.size !== release.size) {
    throw new Error("The Electron Updater feed does not match the authenticated release hashes and size.");
  }
  let url;
  try {
    url = new URL(String(installer.url), UPDATE_FEED_URL);
  } catch {
    throw new Error("The Electron Updater feed contains an invalid installer URL.");
  }
  const feed = new URL(UPDATE_FEED_URL);
  const fileName = decodeURIComponent(url.pathname.slice(url.pathname.lastIndexOf("/") + 1));
  if (url.protocol !== "https:" || url.origin !== feed.origin || url.username || url.password || url.search || url.hash || !url.pathname.startsWith(feed.pathname) || fileName !== release.filename) {
    throw new Error("The Electron Updater feed points outside the authenticated Yenkasa release.");
  }
}
async function verifyDownloadedInstaller(path, release) {
  const info = await lstat(path);
  if (!info.isFile() || info.size !== release.size) {
    throw new Error("The downloaded installer size does not match the authenticated release.");
  }
  const sha256Hash = createHash("sha256");
  const sha512Hash = createHash("sha512");
  for await (const chunk of createReadStream(path)) {
    sha256Hash.update(chunk);
    sha512Hash.update(chunk);
  }
  if (sha256Hash.digest("hex") !== release.sha256 || sha512Hash.digest("base64") !== release.sha512) {
    throw new Error("The downloaded installer does not match the authenticated release hashes.");
  }
}
const { autoUpdater } = updater;
function registerUpdater(options) {
  const current = app.getVersion();
  const supported = app.isPackaged && process.platform === "win32" && process.arch === "x64";
  let state = { current, phase: "unavailable" };
  let screen;
  let busy = false;
  let quitting = false;
  let release = null;
  let feedInfo;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.channel = "beta";
  const publish = (next) => {
    state = { current, ...next };
    screen?.webContents.send("updates:state", state);
  };
  async function show() {
    if (screen) {
      screen.focus();
      return;
    }
    const parent = options.parent();
    screen = new BrowserWindow({
      title: "Yenkasa Business Suite Updates",
      width: 920,
      height: 670,
      minWidth: 680,
      minHeight: 530,
      parent,
      modal: Boolean(parent),
      autoHideMenuBar: true,
      webPreferences: { preload: join(__dirname, "../preload/index.mjs"), contextIsolation: true, nodeIntegration: false, sandbox: false }
    });
    screen.removeMenu();
    screen.on("close", (event) => {
      if (!quitting && ["downloading", "verifying", "installing"].includes(state.phase)) event.preventDefault();
    });
    screen.on("closed", () => {
      screen = void 0;
    });
    await options.loadScreen(screen);
  }
  autoUpdater.on("checking-for-update", () => publish({ phase: "checking" }));
  autoUpdater.on("download-progress", (progress) => {
    if (release) publish({ phase: "downloading", release, percent: progress.percent });
  });
  autoUpdater.on("update-downloaded", () => {
    if (release) publish({ phase: "verifying", release });
  });
  autoUpdater.on("error", (error) => {
    console.error("[updater] Electron Updater error", error);
    publish({ phase: "error", message: "The update could not be completed. Business Suite remains available." });
  });
  async function check(manual) {
    if (busy) {
      if (manual) await show();
      return;
    }
    if (!supported) {
      if (manual) await show();
      return;
    }
    busy = true;
    release = null;
    feedInfo = void 0;
    publish({ phase: "checking" });
    try {
      if (manual) await show();
      const authenticated = await checkUpdate(current);
      if (!authenticated) {
        publish({ phase: "current" });
        return;
      }
      const result = await autoUpdater.checkForUpdates();
      if (!result?.isUpdateAvailable) {
        throw new Error("The authenticated release is absent from the Electron Updater feed.");
      }
      assertFeedMatches(authenticated, result.updateInfo);
      release = authenticated;
      feedInfo = result.updateInfo;
      const displayRelease = { version: authenticated.version, notes: authenticated.notes, size: authenticated.size };
      publish({ phase: "available", release: displayRelease });
      if (!manual) await show();
    } catch (error) {
      console.error("[updater] update check failed", error);
      publish({ phase: "error", message: "The update check could not be completed. Business Suite remains available." });
    } finally {
      busy = false;
    }
  }
  ipcMain.handle("updates:state", (event) => {
    if (event.sender === screen?.webContents && event.senderFrame === screen.webContents.mainFrame) return state;
    return null;
  });
  ipcMain.handle("updates:retry", (event) => {
    if (event.sender === screen?.webContents && event.senderFrame === screen.webContents.mainFrame) return check(true);
  });
  ipcMain.handle("updates:install", async (event) => {
    if (event.sender !== screen?.webContents || event.senderFrame !== screen.webContents.mainFrame || !supported || busy || !release || !feedInfo || state.phase !== "available") return;
    busy = true;
    const selected = release;
    const displayRelease = { version: selected.version, notes: selected.notes, size: selected.size };
    let backendPreparationStarted = false;
    try {
      publish({ phase: "downloading", release: displayRelease, percent: 0 });
      const downloaded = await autoUpdater.downloadUpdate();
      publish({ phase: "verifying", release: displayRelease });
      const installer = downloaded.find((path) => /\.exe$/i.test(path));
      if (!installer) throw new Error("Electron Updater did not return a Windows installer.");
      const confirmed = await checkUpdate(current);
      if (!confirmed || canonicalJson(confirmed) !== canonicalJson(selected)) {
        throw new Error("The authenticated release changed during download.");
      }
      assertFeedMatches(confirmed, feedInfo);
      await verifyDownloadedInstaller(installer, confirmed);
      publish({ phase: "installing", release: displayRelease });
      backendPreparationStarted = true;
      await options.beforeInstall();
      quitting = true;
      autoUpdater.quitAndInstall(false, true);
    } catch (error) {
      console.error("[updater] installation failed", error);
      if (backendPreparationStarted) {
        try {
          await options.recover();
        } catch (recoveryError) {
          console.error("[updater] backend recovery failed", recoveryError);
        }
      }
      publish({ phase: "error", release: displayRelease, message: "Installation failed. Business Suite remains available; check again to retry." });
      busy = false;
    }
  });
  return {
    check: () => check(true),
    async startup() {
      if (!supported) return;
      await check(false);
    }
  };
}
class WorkspaceManager {
  constructor(root) {
    this.root = root;
    mkdirSync(root, { recursive: true });
    this.file = join(root, "workspaces.json");
    this.registry = existsSync(this.file) ? JSON.parse(readFileSync(this.file, "utf8")) : { schemaVersion: 1, activeId: null, workspaces: [] };
    if (this.registry.schemaVersion !== 1 || !Array.isArray(this.registry.workspaces)) throw new Error("Unsupported workspace registry.");
    const ids = /* @__PURE__ */ new Set();
    const industries = /* @__PURE__ */ new Set();
    for (const workspace of this.registry.workspaces) {
      this.path(workspace);
      if (ids.has(workspace.id) || industries.has(workspace.industryId)) throw new Error("Duplicate workspace registry entries require recovery.");
      ids.add(workspace.id);
      industries.add(workspace.industryId);
    }
    if (this.registry.activeId && !ids.has(this.registry.activeId)) throw new Error("Active workspace is missing.");
  }
  registry;
  file;
  list() {
    return structuredClone(this.registry.workspaces);
  }
  active() {
    return this.list().find((item) => item.id === this.registry.activeId);
  }
  path(workspace) {
    const path = resolve(this.root, workspace.directory);
    const rel = relative(this.root, path);
    if (isAbsolute(rel) || rel === ".." || rel.startsWith(`..${sep}`)) throw new Error("Invalid workspace directory.");
    return path;
  }
  adopt(industryId, directory, backupPath) {
    const existing = this.registry.workspaces.find((item) => item.industryId === industryId);
    if (existing) {
      if (resolve(this.path(existing)) !== resolve(this.root, directory)) throw new Error(`Two existing ${industryId} workspaces need manual reconciliation. Neither was modified.`);
      return existing;
    }
    if (!backupPath || !existsSync(backupPath)) throw new Error("A verified backup is required before adopting an existing workspace.");
    return this.add(industryId, directory, backupPath);
  }
  ensure(industryId) {
    if (!/^[A-Z][A-Z0-9_]{1,80}$/.test(industryId)) throw new Error("Invalid industry identifier.");
    return this.registry.workspaces.find((item) => item.industryId === industryId) ?? this.add(industryId, `workspaces/${industryId}`);
  }
  add(industryId, directory, backupPath) {
    const workspace = { id: randomUUID(), industryId, directory, createdAt: (/* @__PURE__ */ new Date()).toISOString(), backupPath };
    mkdirSync(this.path(workspace), { recursive: true });
    this.registry.workspaces.push(workspace);
    this.save();
    return workspace;
  }
  activate(workspace) {
    this.setActive(workspace);
  }
  setActive(workspace) {
    this.registry.activeId = workspace?.id ?? null;
    this.save();
  }
  save() {
    const temporary = `${this.file}.tmp`;
    writeFileSync(temporary, JSON.stringify(this.registry, null, 2), { mode: 384 });
    renameSync(temporary, this.file);
  }
}
let localApi;
let localApiStopping;
let localApiPort = 8765;
let industryPackages;
let savingCloudConfig = false;
let shuttingDown = false;
let backendStoppedForQuit = false;
let updaterInstalling = false;
const bundledSchool = "SCHOOL_MANAGEMENT";
function usesBundledSchool(industryId) {
  const core = version(app.getVersion());
  return industryId === bundledSchool && core !== null && compare(core, version("0.1.3")) >= 0;
}
ipcMain.on("desktop:release-info", (event) => {
  if (event.senderFrame === event.sender.mainFrame && BrowserWindow.fromWebContents(event.sender)) {
    event.returnValue = { version: app.getVersion(), bundledSchool: usesBundledSchool(bundledSchool), apiBaseUrl: `http://127.0.0.1:${localApiPort}` };
  }
});
function cloudConfigPath() {
  const workspace = workspaces?.active();
  return join(workspace ? workspaces.path(workspace) : join(suiteDataPath, "launcher"), "cloud-database-config.json");
}
async function readStoredCloudConfig() {
  try {
    const raw = JSON.parse(await readFile(cloudConfigPath(), "utf8"));
    if (raw.databaseHost && raw.databaseUser && raw.databaseName && raw.encryptedPassword) {
      return {
        projectUrl: raw.projectUrl ?? "",
        projectRef: raw.projectRef ?? "",
        databaseHost: raw.databaseHost,
        databasePort: Number(raw.databasePort ?? 5432),
        databaseName: raw.databaseName,
        databaseUser: raw.databaseUser,
        encryptedPassword: raw.encryptedPassword
      };
    }
    if (!raw.databaseUrl || !raw.encryptedPassword) return null;
    const parsed = new URL(raw.databaseUrl.replace("postgresql+psycopg://", "postgresql://"));
    return {
      projectUrl: raw.projectUrl ?? "",
      projectRef: raw.projectRef ?? "",
      databaseHost: parsed.hostname,
      databasePort: Number(parsed.port || 6543),
      databaseName: decodeURIComponent(parsed.pathname.replace(/^\//, "")),
      databaseUser: decodeURIComponent(parsed.username),
      encryptedPassword: raw.encryptedPassword
    };
  } catch {
    return null;
  }
}
async function decryptCloudPassword(config) {
  if (!config?.encryptedPassword || !safeStorage.isEncryptionAvailable()) return "";
  try {
    return safeStorage.decryptString(Buffer.from(config.encryptedPassword, "base64"));
  } catch {
    return "";
  }
}
async function cloudApiRequest(path, payload, testOnly = false) {
  const response = await fetch(`http://127.0.0.1:${localApiPort}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...testOnly ? { "X-Cloud-Test": "true" } : {}
    },
    body: JSON.stringify(payload)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error?.message ?? body.detail ?? body.message ?? "Supabase connection failed.");
  return body;
}
async function testCloudConfig(input) {
  const current = await readStoredCloudConfig();
  const password = input.databasePassword?.trim() || await decryptCloudPassword(current);
  return cloudApiRequest("/api/cloud/test", { ...input, databasePassword: password }, true);
}
ipcMain.handle("cloud:get-config", async () => {
  const config = await readStoredCloudConfig();
  return {
    projectUrl: config?.projectUrl ?? "",
    projectRef: config?.projectRef ?? "",
    databaseHost: config?.databaseHost ?? "",
    databasePort: config?.databasePort ?? 5432,
    databaseName: config?.databaseName ?? "",
    databaseUser: config?.databaseUser ?? "",
    passwordConfigured: Boolean(config?.encryptedPassword)
  };
});
ipcMain.handle("cloud:test-config", async (_event, input) => {
  await testCloudConfig(input);
  return { ok: true };
});
ipcMain.handle("cloud:save-config", async (_event, input) => {
  if (savingCloudConfig || switchingWorkspace || shuttingDown || updaterInstalling) throw new Error("The workspace backend is busy. Try again shortly.");
  savingCloudConfig = true;
  try {
    const current = await readStoredCloudConfig();
    await testCloudConfig(input);
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("The operating-system credential store is unavailable on this device.");
    }
    const password = input.databasePassword?.trim() || await decryptCloudPassword(current);
    if (!password) throw new Error("Database password is required.");
    const stored = {
      projectUrl: input.projectUrl.trim(),
      projectRef: input.projectRef.trim(),
      databaseHost: input.databaseHost.trim(),
      databasePort: Number(input.databasePort),
      databaseName: input.databaseName.trim(),
      databaseUser: input.databaseUser.trim(),
      encryptedPassword: safeStorage.encryptString(password).toString("base64")
    };
    const configPath = cloudConfigPath();
    await mkdir(join(configPath, ".."), { recursive: true });
    const temporaryPath = `${configPath}.tmp`;
    await writeFile(temporaryPath, JSON.stringify(stored, null, 2), { encoding: "utf8", mode: 384 });
    await chmod(temporaryPath, 384);
    await rename(temporaryPath, configPath);
    await chmod(cloudConfigPath(), 384);
    await restartLocalApi();
    return { ok: true, passwordConfigured: true };
  } finally {
    savingCloudConfig = false;
  }
});
ipcMain.handle("desktop:print", async (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) return false;
  if (!window.isVisible()) window.show();
  window.focus();
  return new Promise((resolve2) => {
    try {
      window.webContents.print(
        { silent: false, printBackground: true },
        (success) => resolve2(success)
      );
    } catch (error) {
      console.error("[print] failed to open system print dialog", error instanceof Error ? error.message : "unknown error");
      resolve2(false);
    }
  });
});
ipcMain.handle(
  "desktop:export-pdf",
  async (event, requestedPath, requestedPageSize) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window) return null;
    let filePath = requestedPath;
    if (!filePath) {
      const result = await dialog.showSaveDialog(window, {
        title: "Save document as PDF",
        defaultPath: "Yenkasa-Invoice.pdf",
        filters: [{ name: "PDF document", extensions: ["pdf"] }]
      });
      if (result.canceled || !result.filePath) return null;
      filePath = result.filePath;
    }
    const pdf = await window.webContents.printToPDF({
      printBackground: true,
      pageSize: requestedPageSize?.startsWith("A5") ? "A5" : requestedPageSize?.startsWith("Letter") ? "Letter" : requestedPageSize?.startsWith("80 mm") ? { width: 8e4, height: 2e5 } : "A4",
      margins: { marginType: "none" }
    });
    await writeFile(filePath, pdf);
    return filePath;
  }
);
ipcMain.handle("school:pick-logo", async (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) return null;
  const result = await dialog.showOpenDialog(window, {
    title: "Choose school logo",
    properties: ["openFile"],
    filters: [{ name: "School logo", extensions: ["png", "jpg", "jpeg", "webp"] }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const filePath = result.filePaths[0];
  const file = await readFile(filePath);
  if (file.byteLength > 2 * 1024 * 1024) throw new Error("School logo must not exceed 2 MB.");
  const extension = filePath.split(".").pop()?.toLowerCase();
  const mime = extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : "image/jpeg";
  return { fileName: filePath.split(/[\\/]/).pop() ?? "school-logo", size: file.byteLength, dataUrl: `data:${mime};base64,${file.toString("base64")}` };
});
ipcMain.handle("industry:available", async () => {
  if (!industryPackages) throw new Error("Industry package service is not ready.");
  return industryPackages.availablePackages();
});
ipcMain.handle("industry:installed", async () => industryPackages?.installedPackages() ?? []);
ipcMain.handle("industry:installation-details", async (_event, industryId) => {
  if (!industryPackages) throw new Error("Industry package service is not ready.");
  return industryPackages.installationDetails(industryId);
});
ipcMain.handle("industry:download", async (_event, industryId) => {
  if (!industryPackages) throw new Error("Industry package service is not ready.");
  return industryPackages.beginDownload(industryId);
});
ipcMain.handle("industry:pause-download", async () => industryPackages?.pauseDownload());
ipcMain.handle("industry:resume-download", async () => industryPackages?.resumeDownload());
ipcMain.handle("industry:retry-download", async () => industryPackages?.retryDownload());
ipcMain.handle("industry:cancel-download", async () => industryPackages?.cancelDownload());
ipcMain.handle("industry:install", async (event, industryId) => {
  if (!industryPackages) throw new Error("Industry package service is not ready.");
  return industryPackages.installDownloadedPackage(industryId, (step, percent) => {
    event.sender.send("industry:install-progress", { industryId, step, percent });
  });
});
ipcMain.handle("industry:launch-installed", async (event, industryId) => {
  if (workspaces.active()?.industryId !== industryId) throw new Error("Open this industry workspace before launching its application.");
  const entry = await resolveIndustryEntry(industryId);
  if (!entry) throw new Error(`No installed package is registered for ${industryId}.`);
  await writeFile(activeIndustryPath(), JSON.stringify({ industryId, version: entry.version }, null, 2), { mode: 384 });
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) throw new Error("The application window is unavailable.");
  await window.loadFile(entry.entryPoint, entry.bundled ? { query: { bundledSchool: "1" } } : void 0);
  return true;
});
ipcMain.handle("workspace:current", () => {
  const active = workspaces.active();
  return active ? { ...active, databaseConfigured: existsSync(activeIndustryPath()) } : null;
});
ipcMain.handle("workspace:list", () => workspaces.list());
ipcMain.handle("workspace:open", async (_event, industryId) => switchOrganizationWorkspace(industryId));
ipcMain.handle("industry:rollback", async (event, industryId) => {
  if (workspaces.active()?.industryId !== industryId) throw new Error("Open this industry workspace before changing its package version.");
  if (!industryPackages) throw new Error("Industry package service is not ready.");
  const previous = await industryPackages.rollbackInstalledPackage(industryId);
  await writeFile(activeIndustryPath(), JSON.stringify({ industryId, version: previous.version }, null, 2), { mode: 384 });
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) throw new Error("The application window is unavailable.");
  await window.loadFile(previous.entryPoint);
  return previous;
});
async function findAvailableLocalApiPort() {
  const candidates = [0];
  for (const candidate of candidates) {
    const availablePort = await new Promise((resolve2) => {
      const probe = createServer();
      probe.once("error", () => resolve2(null));
      probe.listen({ host: "127.0.0.1", port: candidate }, () => {
        const address = probe.address();
        const port = typeof address === "object" && address ? address.port : null;
        probe.close(() => resolve2(port));
      });
    });
    if (availablePort !== null) return availablePort;
  }
  throw new Error("No local port is available for the Yenkasa backend.");
}
async function startLocalApi(reusePort = false) {
  if (shuttingDown) throw new Error("The application is closing.");
  if (localApi && localApi.exitCode === null && localApi.signalCode === null) throw new Error("The local backend is already running.");
  if (!reusePort) {
    localApiPort = await findAvailableLocalApiPort();
    if (shuttingDown) throw new Error("The application is closing.");
  }
  process.env.LOCAL_API_PORT = String(localApiPort);
  const isPackaged = app.isPackaged;
  const servicePath = isPackaged ? join(process.resourcesPath, "local-api") : join(__dirname, "../../../..", "services/local-api");
  const developmentPython = join(servicePath, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
  const python = isPackaged ? join(servicePath, process.platform === "win32" ? "local-api.exe" : "local-api") : process.env.PYTHON ?? (existsSync(developmentPython) ? developmentPython : process.platform === "win32" ? "python" : "python3");
  const args = isPackaged ? [] : [
    "-m",
    "uvicorn",
    "app.main:app",
    "--host",
    "127.0.0.1",
    "--port",
    String(localApiPort)
  ];
  if (isPackaged && !existsSync(python)) throw new Error("The packaged local backend is missing.");
  localApi = spawn(python, args, {
    cwd: servicePath,
    env: {
      ...process.env,
      // Never inherit another workspace's operational database or sync target.
      DATABASE_URL: "",
      CLOUD_DATABASE_URL: "",
      SYNC_BACKEND_URL: "",
      SUPABASE_URL: "",
      SUPABASE_PROJECT_REF: "",
      SUPABASE_PUBLISHABLE_KEY: "",
      SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
      LOCAL_DATABASE_URL: "",
      YENKASA_WORKSPACE_ID: workspaces.active()?.id ?? "",
      YENKASA_WORKSPACE_INDUSTRY: workspaces.active()?.industryId ?? "",
      APP_ENV: isPackaged ? "production" : process.env.APP_ENV ?? "development",
      DEVICE_ACTIVATION_REQUIRED: isPackaged ? "true" : process.env.DEVICE_ACTIVATION_REQUIRED ?? "true",
      LOCAL_API_HOST: "127.0.0.1",
      LOCAL_API_PORT: String(localApiPort),
      YENKASA_BACKEND_PARENT_PIPE: isPackaged ? "1" : "",
      ...cloudEnvironment(),
      ...telemetryEnvironment(),
      YENKASA_DATA_DIR: join(workspaces.active() ? workspaces.path(workspaces.active()) : join(suiteDataPath, "launcher"), "data")
    },
    stdio: [isPackaged ? "pipe" : "ignore", "pipe", "pipe"],
    windowsHide: true
  });
  localApi.on(
    "error",
    (error) => console.error("[local-api] failed to start", error.message)
  );
  localApi.stdout?.on(
    "data",
    (chunk) => console.log(`[local-api] ${String(chunk).trim()}`)
  );
  localApi.stderr?.on(
    "data",
    (chunk) => console.error(`[local-api] ${String(chunk).trim()}`)
  );
}
function cloudEnvironment() {
  try {
    const config = JSON.parse(readFileSync(cloudConfigPath(), "utf8"));
    if (!config) return {};
    const password = decryptCloudPasswordSync(config);
    if (!password) return {};
    const parsed = new URL("postgresql://localhost");
    parsed.username = config.databaseUser;
    parsed.password = password;
    parsed.hostname = config.databaseHost;
    parsed.port = String(config.databasePort);
    parsed.pathname = `/${config.databaseName}`;
    parsed.searchParams.set("sslmode", "require");
    return {
      SUPABASE_URL: config.projectUrl,
      SUPABASE_PROJECT_REF: config.projectRef,
      CLOUD_DATABASE_URL: parsed.toString().replace("postgresql://", "postgresql+psycopg://")
    };
  } catch {
    return {};
  }
}
function telemetryEnvironment() {
  const inheritedUrl = process.env.YENKASA_TELEMETRY_API_URL?.trim() ?? "";
  const inheritedToken = process.env.YENKASA_TELEMETRY_ENROLLMENT_TOKEN?.trim() ?? "";
  if (inheritedUrl) return {
    YENKASA_TELEMETRY_API_URL: inheritedUrl,
    YENKASA_TELEMETRY_ENROLLMENT_TOKEN: inheritedToken
  };
  const candidates = [
    join(suiteDataPath, "telemetry-client.json"),
    ...app.isPackaged ? [join(process.resourcesPath, "telemetry-client.json")] : []
  ];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(readFileSync(candidate, "utf8"));
      const apiUrl = parsed.apiUrl?.trim() ?? "";
      if (!apiUrl.startsWith("https://")) continue;
      return {
        YENKASA_TELEMETRY_API_URL: apiUrl,
        YENKASA_TELEMETRY_ENROLLMENT_TOKEN: parsed.enrollmentToken?.trim() ?? ""
      };
    } catch {
    }
  }
  return {};
}
function decryptCloudPasswordSync(config) {
  if (!config?.encryptedPassword || !safeStorage.isEncryptionAvailable()) return "";
  try {
    return safeStorage.decryptString(Buffer.from(config.encryptedPassword, "base64"));
  } catch {
    return "";
  }
}
async function stopLocalApi() {
  if (localApiStopping) return localApiStopping;
  if (localApi?.pid && localApi.exitCode === null && localApi.signalCode === null) {
    const processToStop = localApi;
    localApiStopping = new Promise((resolve2, reject) => {
      const force = setTimeout(() => {
        if (process.platform === "win32" && processToStop.pid) {
          const killer = spawn("taskkill.exe", ["/PID", String(processToStop.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
          killer.on("error", () => processToStop.kill());
        } else processToStop.kill("SIGKILL");
      }, 5e3);
      const timeout = setTimeout(() => reject(new Error("The previous workspace backend did not stop. Workspace switch cancelled.")), 1e4);
      processToStop.once("exit", () => {
        clearTimeout(force);
        clearTimeout(timeout);
        resolve2();
      });
      if (processToStop.stdin) {
        processToStop.stdin.on("error", () => void 0);
        processToStop.stdin.end();
      } else if (process.platform !== "win32") processToStop.kill();
    });
    try {
      await localApiStopping;
    } finally {
      localApiStopping = void 0;
    }
  }
  localApi = void 0;
}
async function restartLocalApi() {
  await stopLocalApi();
  await startLocalApi(true);
  await waitForLocalApiReady();
}
async function waitForLocalApiReady(timeoutMs = 6e4) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    if (!localApi?.pid || localApi.exitCode !== null || localApi.signalCode !== null) throw new Error("The local backend exited before becoming ready.");
    try {
      const response = await fetch(
        `http://127.0.0.1:${localApiPort}/health`
      );
      if (response.ok) {
        const health = await response.json();
        const expectedWorkspace = workspaces.active();
        if (health.workspaceId === (expectedWorkspace?.id ?? "") && health.industryId === (expectedWorkspace?.industryId ?? "")) {
          return;
        }
        throw new Error(
          `Backend workspace mismatch: expected ${expectedWorkspace?.industryId ?? "launcher"}, received ${health.industryId ?? "unknown"}`
        );
      }
      lastError = new Error(
        `Local API health check returned ${response.status}.`
      );
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve2) => setTimeout(resolve2, 200));
  }
  throw lastError instanceof Error ? lastError : new Error("The local API did not restart after saving the database configuration.");
}
async function createWindow() {
  const iconPath = join(
    app.isPackaged ? process.resourcesPath : app.getAppPath(),
    app.isPackaged ? "branding/yenkasa-africa-emblem.ico" : "src/assets/branding/yenkasa-africa-emblem.ico"
  );
  const window = new BrowserWindow({
    width: 1586,
    height: 992,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: "#f8fafc",
    icon: iconPath,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      // The preload exposes only the narrow print/PDF bridge below. Keeping
      // Node integration disabled and context isolation enabled preserves the
      // renderer boundary while allowing Electron's preload IPC to load in
      // both development and packaged builds.
      sandbox: false,
      preload: join(__dirname, "../preload/index.mjs")
    }
  });
  window.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key.toLowerCase() === "i" && input.shift && (process.platform === "darwin" ? input.meta : input.control)) {
      event.preventDefault();
      void window.loadFile(join(__dirname, "../renderer/index.html"), { query: { chooseWorkspace: "1" } });
    }
  });
  window.webContents.on("did-fail-load", (_event, code, description, url) => {
    console.error("[Renderer load failure]", code, description, url);
  });
  window.webContents.on("render-process-gone", (_event, details) => {
    console.error("[Renderer crashed]", details);
  });
  window.webContents.on("console-message", (...args) => {
    console.log("[Renderer console]", ...args.slice(1));
  });
  const activePackage = app.isPackaged ? await getActiveIndustryEntry() : null;
  if (activePackage) {
    await window.loadFile(activePackage.entryPoint, activePackage.bundled ? { query: { bundledSchool: "1" } } : void 0);
  } else if (process.env.ELECTRON_RENDERER_URL) {
    await window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    await window.loadFile(join(__dirname, "../renderer/index.html"));
  }
}
function activeIndustryPath() {
  const workspace = workspaces.active();
  return join(workspace ? workspaces.path(workspace) : join(suiteDataPath, "launcher"), "active-industry.json");
}
async function resolveIndustryEntry(industryId) {
  const installed = (await industryPackages?.installedPackages())?.find((item) => item.industryId === industryId);
  if (!usesBundledSchool(industryId)) return installed ? { ...installed, bundled: false } : null;
  const core = version(app.getVersion());
  const installedVersion = installed && version(installed.version);
  if (installed && installedVersion && compare(installedVersion, core) > 0) return { ...installed, bundled: false };
  return { version: app.getVersion(), entryPoint: join(__dirname, "../renderer/index.html"), bundled: true };
}
async function getActiveIndustryEntry() {
  try {
    const active = JSON.parse(await readFile(activeIndustryPath(), "utf8"));
    if (active.industryId !== workspaces.active()?.industryId) return null;
    return await resolveIndustryEntry(active.industryId);
  } catch {
    return null;
  }
}
if (process.env.YENKASA_CLEAN_INSTALL_DIR) {
  const cleanProfilePath = resolve(process.env.YENKASA_CLEAN_INSTALL_DIR);
  mkdirSync(cleanProfilePath, { recursive: true });
  app.setPath("userData", cleanProfilePath);
  console.info("[installer-test] isolated profile:", app.getPath("userData"));
} else if (process.argv.includes("--clean-install-test")) {
  app.setPath("userData", join(app.getPath("temp"), "YenkasaBusinessSuite-clean-install-test"));
  console.info("[installer-test] isolated profile:", app.getPath("userData"));
}
const suiteDataPath = app.getPath("userData");
if (!app.requestSingleInstanceLock()) app.exit(0);
const workspaces = new WorkspaceManager(suiteDataPath);
for (const directory of [".", ...industryPackageCatalog.map((item) => `organizations/${item.industryId}`)]) {
  const path = resolve(suiteDataPath, directory);
  if (!existsSync(join(path, "data", "yenkasa-local.db")) || workspaces.list().some((item) => workspaces.path(item) === path)) continue;
  const service = app.isPackaged ? join(process.resourcesPath, "local-api") : join(__dirname, "../../../..", "services/local-api");
  const executable = app.isPackaged ? join(service, process.platform === "win32" ? "local-api.exe" : "local-api") : join(service, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
  const args = app.isPackaged ? ["--inspect-workspace", path] : [join(service, "workspace_storage.py"), path];
  const inspected = JSON.parse(execFileSync(executable, args, { encoding: "utf8", timeout: 3e4 }));
  if (inspected.industryId && inspected.backupPath) {
    workspaces.adopt(inspected.industryId, directory, inspected.backupPath);
  }
}
const activeWorkspace = workspaces.active();
const runtimePath = activeWorkspace ? workspaces.path(activeWorkspace) : join(suiteDataPath, "launcher");
mkdirSync(runtimePath, { recursive: true });
app.setPath("userData", runtimePath);
app.setPath("sessionData", runtimePath);
let switchingWorkspace = false;
async function switchOrganizationWorkspace(industryId) {
  if (!industryPackageCatalog.some((item) => item.industryId === industryId && item.releaseStatus !== "COMING_SOON")) throw new Error("This industry is not available.");
  if (workspaces.active()?.industryId === industryId) return false;
  if (switchingWorkspace || savingCloudConfig || shuttingDown || updaterInstalling) throw new Error("The workspace backend is busy. Try again shortly.");
  switchingWorkspace = true;
  if (app.isPackaged && !await resolveIndustryEntry(industryId)) {
    switchingWorkspace = false;
    throw new Error("Install the industry package from the launcher first.");
  }
  const previous = workspaces.active();
  try {
    await stopLocalApi();
    const workspace = workspaces.ensure(industryId);
    workspaces.activate(workspace);
    await startLocalApi();
    await waitForLocalApiReady();
    const selectionResponse = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`);
    if (!selectionResponse.ok) throw new Error("The selected workspace could not be read.");
    const selection = await selectionResponse.json();
    if (selection.industryProfile && selection.industryProfile !== industryId) throw new Error(`Workspace database belongs to ${selection.industryProfile}, not ${industryId}.`);
    if (!selection.industryProfile) {
      const response = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`, { method: "PUT", headers: { "Content-Type": "application/json", "X-Role": "HQ_ADMIN" }, body: JSON.stringify({ industryProfile: industryId }) });
      if (!response.ok) throw new Error("Unable to initialize the selected workspace.");
    }
    process.env.LOCAL_API_PORT = String(localApiPort);
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) throw new Error("The application window is unavailable.");
    if (app.isPackaged) await window.loadFile(join(__dirname, "../renderer/index.html"), { query: { configureIndustry: industryId } });
    else await window.webContents.reload();
    return true;
  } catch (error) {
    await stopLocalApi();
    workspaces.setActive(previous);
    try {
      await startLocalApi();
      await waitForLocalApiReady();
    } catch (recoveryError) {
      console.error("[workspace] failed to recover previous backend", recoveryError);
    }
    switchingWorkspace = false;
    throw error;
  } finally {
    switchingWorkspace = false;
  }
}
app.whenReady().then(async () => {
  const updater2 = registerUpdater({
    parent: () => BrowserWindow.getAllWindows()[0],
    loadScreen: (window) => {
      if (process.env.ELECTRON_RENDERER_URL && !app.isPackaged) {
        const url = new URL(process.env.ELECTRON_RENDERER_URL);
        url.searchParams.set("coreUpdate", "1");
        return window.loadURL(url.href);
      }
      return window.loadFile(join(__dirname, "../renderer/index.html"), { query: { coreUpdate: "1" } });
    },
    beforeInstall: async () => {
      if (switchingWorkspace || savingCloudConfig || shuttingDown) throw new Error("Wait for the workspace backend to finish.");
      updaterInstalling = true;
      await stopLocalApi();
      backendStoppedForQuit = true;
    },
    recover: async () => {
      try {
        await restartLocalApi();
      } finally {
        backendStoppedForQuit = false;
        updaterInstalling = false;
      }
    }
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...process.platform === "darwin" ? [{ role: "appMenu" }] : [],
    { label: "Workspaces", submenu: [
      { label: "Choose industry...", accelerator: "CmdOrCtrl+Shift+I", click: () => {
        const window = BrowserWindow.getAllWindows()[0];
        if (window) void window.loadFile(join(__dirname, "../renderer/index.html"), { query: { chooseWorkspace: "1" } });
      } },
      ...industryPackageCatalog.filter((item) => item.releaseStatus !== "COMING_SOON").map((item) => ({ label: item.packageName, click: () => {
        void switchOrganizationWorkspace(item.industryId).catch((error) => dialog.showErrorBox("Unable to switch workspace", String(error.message)));
      } }))
    ] },
    { label: "Settings", submenu: [{ label: "Check for Updates", click: () => {
      void updater2.check();
    } }] },
    { role: "editMenu" },
    { role: "windowMenu" }
  ]));
  industryPackages = new IndustryPackageManager({
    rootPath: suiteDataPath,
    platform: process.platform,
    architecture: process.arch,
    coreVersion: app.getVersion(),
    schoolBaseline: usesBundledSchool(bundledSchool) ? app.getVersion() : void 0,
    fetchImpl: (input, init) => net.fetch(input instanceof URL ? input.toString() : input, init),
    onProgress: (snapshot) => {
      for (const window of BrowserWindow.getAllWindows()) window.webContents.send("industry:download-progress", snapshot);
    }
  });
  await startLocalApi();
  await waitForLocalApiReady();
  if (activeWorkspace) {
    const selection = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`).then((response) => response.json());
    if (selection.industryProfile && selection.industryProfile !== activeWorkspace.industryId) throw new Error("Workspace database industry does not match its registry.");
    if (!selection.industryProfile) {
      const response = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`, { method: "PUT", headers: { "Content-Type": "application/json", "X-Role": "HQ_ADMIN" }, body: JSON.stringify({ industryProfile: activeWorkspace.industryId }) });
      if (!response.ok) throw new Error("Unable to initialize the selected workspace.");
    }
  }
  process.env.LOCAL_API_PORT = String(localApiPort);
  await createWindow();
  void updater2.startup();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});
app.on("before-quit", (event) => {
  if (backendStoppedForQuit) return;
  event.preventDefault();
  if (shuttingDown) return;
  shuttingDown = true;
  void stopLocalApi().then(() => {
    backendStoppedForQuit = true;
    app.quit();
  }).catch((error) => {
    shuttingDown = false;
    console.error("[local-api] shutdown failed", error);
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
