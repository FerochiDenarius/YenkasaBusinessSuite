import { ipcMain, safeStorage, BrowserWindow, dialog, app, Menu } from "electron";
import { execFileSync, spawn } from "node:child_process";
import { createReadStream, mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { readFile, stat, statfs, readdir, writeFile, rename, mkdir, rm, open, chmod } from "node:fs/promises";
import { createServer } from "node:net";
import { join, resolve, relative, sep, isAbsolute, dirname } from "node:path";
import { verify, createHash, randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import * as tar from "tar";
import __cjs_mod__ from "node:module";
const __filename = import.meta.filename;
const __dirname = import.meta.dirname;
const require2 = __cjs_mod__.createRequire(import.meta.url);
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
    packageVersion: "0.1.0",
    minimumCoreVersion: "0.1.0",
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
    packageVersion: "0.1.0",
    minimumCoreVersion: "0.1.0",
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
    packageVersion: "0.1.0",
    minimumCoreVersion: "0.1.0",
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
    packageVersion: "0.1.0",
    minimumCoreVersion: "0.1.0",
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
    const releasesResponse = await fetchWithRetry(this.options.releaseApiUrl ?? industryRegistryReleaseApi, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "YenkasaBusinessSuite-PackageManager/1.0" }
    });
    if (!releasesResponse.ok) throw new Error(`GitHub release registry request failed (${releasesResponse.status}).`);
    const releases = await releasesResponse.json();
    const release = releases.find((item) => item.prerelease && item.tag_name?.startsWith("industry-packages-"));
    const registryAsset = release?.assets?.find((asset) => asset.name === "industry-registry.json");
    if (!registryAsset) throw new Error("No signed industry package registry has been published yet.");
    const registryResponse = await fetchWithRetry(registryAsset.browser_download_url);
    if (!registryResponse.ok) throw new Error(`Signed package registry download failed (${registryResponse.status}).`);
    const bytes = await readBoundedResponse(registryResponse, MAX_MANIFEST_BYTES);
    const registry = JSON.parse(bytes.toString("utf8"));
    if (registry.schemaVersion !== 1 || !Array.isArray(registry.packages)) throw new Error("Package registry format is unsupported.");
    return registry.packages.filter((manifest) => this.verifyManifest(manifest));
  }
  async installedPackages() {
    try {
      const parsed = JSON.parse(await readFile(join(this.packageRoot, "installed.json"), "utf8"));
      const valid = [];
      for (const item of parsed) {
        const path = resolve(item.entryPoint);
        const rel = relative(this.packageRoot, path);
        if (rel && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel) && (await stat(path).catch(() => null))?.isFile()) valid.push(item);
      }
      return valid;
    } catch {
      return [];
    }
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
    for (const version of await readdir(packageDirectory).catch(() => [])) {
      if (version === current.version || version.includes(".staging") || version.includes(".previous")) continue;
      const entryPoint = join(packageDirectory, version, "index.html");
      const descriptorPath = join(packageDirectory, version, "industry-package.json");
      try {
        const descriptor = JSON.parse(await readFile(descriptorPath, "utf8"));
        if (descriptor.industryId === industryId && descriptor.version === version && descriptor.entryPoint === "index.html" && (await stat(entryPoint)).isFile()) previousVersions.push({ version, entryPoint });
      } catch {
      }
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
    const manifest = manifests.find((item) => item.industryId === industryId);
    if (!manifest) throw new Error(`No signed release is available for ${industryId}.`);
    const asset = manifest.assets.find((item) => (item.operatingSystem === this.osName() || item.operatingSystem === "all") && (item.architecture === this.archName() || item.architecture === "all"));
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
      const response = await fetch(job.asset.downloadUrl, {
        headers: { ...offset ? { Range: `bytes=${offset}-` } : {}, "User-Agent": "YenkasaBusinessSuite-PackageManager/1.0" },
        redirect: "follow",
        signal: job.controller.signal
      });
      const finalUrl = new URL(response.url);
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
async function fetchWithRetry(url, init = {}, attempts = 4) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(2e4) });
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
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => `${JSON.stringify(key)}:${canonicalIndustryJson(item)}`).join(",")}}`;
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
  const parse = (version) => version.replace(/^v/, "").split(".").map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(required);
  const b = parse(current);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
}
function isSemver(value) {
  return /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(value);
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
    this.registry.activeId = workspace.id;
    this.save();
  }
  save() {
    const temporary = `${this.file}.tmp`;
    writeFileSync(temporary, JSON.stringify(this.registry, null, 2), { mode: 384 });
    renameSync(temporary, this.file);
  }
}
let localApi;
let localApiPort = 8765;
let industryPackages;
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
  const installed = await industryPackages?.installedPackages();
  const entry = installed?.find((item) => item.industryId === industryId);
  if (!entry) throw new Error(`No installed package is registered for ${industryId}.`);
  await writeFile(join(app.getPath("userData"), "active-industry.json"), JSON.stringify({ industryId, version: entry.version }, null, 2), { mode: 384 });
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) throw new Error("The application window is unavailable.");
  await window.loadFile(entry.entryPoint);
  return true;
});
ipcMain.handle("workspace:current", () => {
  const active = workspaces.active();
  return active ? { ...active, databaseConfigured: existsSync(join(app.getPath("userData"), "active-industry.json")) } : null;
});
ipcMain.handle("workspace:list", () => workspaces.list());
ipcMain.handle("workspace:open", async (_event, industryId) => switchOrganizationWorkspace(industryId));
ipcMain.handle("industry:rollback", async (event, industryId) => {
  if (workspaces.active()?.industryId !== industryId) throw new Error("Open this industry workspace before changing its package version.");
  if (!industryPackages) throw new Error("Industry package service is not ready.");
  const previous = await industryPackages.rollbackInstalledPackage(industryId);
  await writeFile(join(app.getPath("userData"), "active-industry.json"), JSON.stringify({ industryId, version: previous.version }, null, 2), { mode: 384 });
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) throw new Error("The application window is unavailable.");
  await window.loadFile(previous.entryPoint);
  return previous;
});
async function findAvailableLocalApiPort() {
  const candidates = [.../* @__PURE__ */ new Set([localApiPort, 8765, 18765, 0])];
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
async function startLocalApi() {
  localApiPort = await findAvailableLocalApiPort();
  process.env.LOCAL_API_PORT = String(localApiPort);
  const isPackaged = app.isPackaged;
  const servicePath = isPackaged ? join(process.resourcesPath, "local-api") : join(__dirname, "../../../..", "services/local-api");
  const developmentPython = join(servicePath, ".venv", "bin", "python");
  const python = isPackaged ? join(servicePath, process.platform === "win32" ? "local-api.exe" : "local-api") : process.env.PYTHON ?? (existsSync(developmentPython) ? developmentPython : "python3");
  const args = isPackaged ? [] : [
    "-m",
    "uvicorn",
    "app.main:app",
    "--host",
    "127.0.0.1",
    "--port",
    String(localApiPort)
  ];
  if (isPackaged && !existsSync(python)) return;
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
      ...cloudEnvironment(),
      ...telemetryEnvironment(),
      YENKASA_DATA_DIR: join(workspaces.active() ? workspaces.path(workspaces.active()) : join(suiteDataPath, "launcher"), "data")
    },
    stdio: ["ignore", "pipe", "pipe"]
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
  if (localApi && localApi.exitCode === null && localApi.signalCode === null) {
    const processToStop = localApi;
    await new Promise((resolve2, reject) => {
      const force = setTimeout(() => processToStop.kill("SIGKILL"), 5e3);
      const timeout = setTimeout(() => reject(new Error("The previous workspace backend did not stop. Workspace switch cancelled.")), 1e4);
      processToStop.once("exit", () => {
        clearTimeout(force);
        clearTimeout(timeout);
        resolve2();
      });
      processToStop.kill();
    });
  }
  localApi = void 0;
}
async function restartLocalApi() {
  await stopLocalApi();
  await startLocalApi();
  await waitForLocalApiReady();
}
async function waitForLocalApiReady(timeoutMs = 15e3) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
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
  const window = new BrowserWindow({
    width: 1586,
    height: 992,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: "#f8fafc",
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
    await window.loadFile(activePackage);
  } else if (process.env.ELECTRON_RENDERER_URL) {
    await window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    await window.loadFile(join(__dirname, "../renderer/index.html"));
  }
}
async function getActiveIndustryEntry() {
  try {
    const active = JSON.parse(await readFile(join(app.getPath("userData"), "active-industry.json"), "utf8"));
    if (active.industryId !== workspaces.active()?.industryId) return null;
    const installed = await industryPackages?.installedPackages();
    return installed?.find((item) => item.industryId === active.industryId)?.entryPoint ?? null;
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
    const workspace = workspaces.adopt(inspected.industryId, directory, inspected.backupPath);
    if (!workspaces.active()) workspaces.activate(workspace);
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
  if (switchingWorkspace) throw new Error("A workspace switch is already in progress.");
  if (app.isPackaged && !(await industryPackages?.installedPackages())?.some((item) => item.industryId === industryId)) throw new Error("Install the industry package from the launcher first.");
  switchingWorkspace = true;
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
    if (app.isPackaged) await window.loadFile(join(__dirname, "../renderer/index.html"));
    else await window.webContents.reload();
    return true;
  } catch (error) {
    await stopLocalApi();
    if (previous) workspaces.activate(previous);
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
  if (app.isPackaged) {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...process.platform === "darwin" ? [{ role: "appMenu" }] : [],
      { label: "Workspaces", submenu: [
        { label: "Choose industry…", accelerator: "CmdOrCtrl+Shift+I", click: () => {
          const window = BrowserWindow.getAllWindows()[0];
          if (window) void window.loadFile(join(__dirname, "../renderer/index.html"), { query: { chooseWorkspace: "1" } });
        } },
        ...industryPackageCatalog.filter((item) => item.releaseStatus !== "COMING_SOON").map((item) => ({ label: item.packageName, click: () => {
          void switchOrganizationWorkspace(item.industryId).catch((error) => dialog.showErrorBox("Unable to switch workspace", String(error.message)));
        } }))
      ] },
      { role: "editMenu" },
      { role: "windowMenu" }
    ]));
  }
  industryPackages = new IndustryPackageManager({
    rootPath: suiteDataPath,
    platform: process.platform,
    architecture: process.arch,
    coreVersion: app.getVersion(),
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
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});
app.on("before-quit", () => {
  void stopLocalApi();
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
