import { app, ipcMain, BrowserWindow, dialog, Menu, net, safeStorage, session } from "electron";
import { execFile, spawn, execFileSync } from "node:child_process";
import { createReadStream, rmSync, mkdirSync, writeFileSync, renameSync, statSync, readFileSync, truncateSync, appendFileSync, existsSync, realpathSync, lstatSync, readdirSync } from "node:fs";
import { realpath, lstat, readFile, stat, statfs, readdir, writeFile, rename, mkdir, rm, open, mkdtemp, unlink, chmod } from "node:fs/promises";
import { createServer } from "node:net";
import { createHash, verify, randomUUID, createPublicKey, randomBytes } from "node:crypto";
import { resolve, join, dirname, relative, sep, isAbsolute, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";
import * as tar from "tar";
import { promisify } from "node:util";
import updater from "electron-updater";
import { createInterface } from "node:readline";
import __cjs_mod__ from "node:module";
const __filename = import.meta.filename;
const __dirname = import.meta.dirname;
const require2 = __cjs_mod__.createRequire(import.meta.url);
function isBackendDescriptor(value, platform, architecture) {
  if (!value || typeof value !== "object") return false;
  const descriptor = value;
  return (platform === "win32" && architecture === "x64" || platform === "darwin" && ["x64", "arm64"].includes(architecture)) && descriptor.kind === "executable-v1" && descriptor.platform === platform && descriptor.architecture === architecture && descriptor.entryPoint === (platform === "win32" ? "backend/runtime.exe" : "backend/runtime") && typeof descriptor.sha256 === "string" && /^[a-f0-9]{64}$/i.test(descriptor.sha256);
}
async function resolveVerifiedBackend(packageRoot, descriptor, platform, architecture) {
  if (descriptor?.platform !== platform || descriptor.architecture !== architecture) {
    throw new Error("Incompatible backend runtime");
  }
  if (!isBackendDescriptor(descriptor, platform, architecture)) throw new Error("Invalid backend descriptor");
  const root = await realpath(resolve(packageRoot));
  const directory = join(root, "backend");
  const executable = join(root, ...descriptor.entryPoint.split("/"));
  const dirInfo = await lstat(directory);
  const fileInfo = await lstat(executable);
  if (!dirInfo.isDirectory() || dirInfo.isSymbolicLink() || !fileInfo.isFile() || fileInfo.isSymbolicLink() || fileInfo.nlink !== 1 || await realpath(executable) !== executable) throw new Error("Unsafe backend executable path");
  if (platform === "darwin" && !(fileInfo.mode & 64)) throw new Error("Backend is not executable");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(executable)) hash.update(chunk);
  if (hash.digest("hex") !== descriptor.sha256.toLowerCase()) throw new Error("Backend checksum mismatch");
  return executable;
}
function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((key2) => JSON.stringify(key2) + ":" + canonicalJson(value[key2])).join(",") + "}";
  }
  return JSON.stringify(value);
}
const sha256 = /^[a-f0-9]{64}$/;
function version$1(value) {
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
    industryId: "BUILDERS_STOCK_MANAGEMENT",
    packageName: "builders-stock",
    packageVersion: "0.1.14",
    minimumCoreVersion: "0.1.14",
    supportedOperatingSystems: ["windows", "macos"],
    downloadUrl: null,
    packageSizeBytes: null,
    sha256: null,
    signature: { algorithm: "Ed25519", value: null, publicKeyId: null },
    requiredDependencies: ["yenkasa-core-auth", "local-sqlite-api", "sync-outbox"],
    databaseMigrationVersion: "0006_inventory_restructuring",
    frontendEntryPoint: "apps/desktop/src/industries/builders-stock/index.ts",
    backendEntryPoint: "services/local-api/app/main.py",
    localDevelopmentSource: "apps/desktop/src/industries/builders-stock",
    releaseStatus: "LOCAL_SOURCE"
  },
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
    releaseStatus: "NOT_PUBLISHED"
  }
];
const MAX_MANIFEST_BYTES = 1024 * 1024;
const MAX_PACKAGE_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_EXTRACTED_BYTES = 3 * 1024 * 1024 * 1024;
const ALLOWED_DOWNLOAD_HOSTS = /* @__PURE__ */ new Set(["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"]);
const SERVER_ORIGIN = "https://yenkasa-update-server-staging.enkasa-ontrol-enter.workers.dev";
const SERVER_KEY_ID = "yenkasa-staging-2026-12-r2";
const SERVER_KEY = "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAN3+I57MGlCEHv5rcfTItu8cBy/DqhepyVg/+m/qfMSQ=\n-----END PUBLIC KEY-----\n";
const SERVER_INDUSTRIES = {
  BUILDERS_STOCK_MANAGEMENT: ["builders-stock", "Builders Stock Management", "0006_inventory_restructuring"],
  SCHOOL_MANAGEMENT: ["school-management", "School Management", "0008_school_management_setup"],
  BLOCK_FACTORY_MANUFACTURING: ["block-factory", "Block Factory Manufacturing", "0007_manufacturing_engine"],
  BEVERAGE_WATER_MANUFACTURING: ["drinks-manufacturing", "Beverage and Water Manufacturing", "0002_delivery"]
};
function serverManifest(envelope, industryId, publicKey = SERVER_KEY) {
  try {
    const m = envelope.manifest;
    const sig = envelope.signature;
    const [packageName, industryName, migrationVersion] = SERVER_INDUSTRIES[industryId];
    if (sig.algorithm !== "Ed25519" || sig.keyId !== SERVER_KEY_ID || !verify(null, Buffer.from(canonicalIndustryJson(m)), publicKey, Buffer.from(sig.value, "base64")) || m.schemaVersion !== 1 || m.environment !== "staging" || m.application !== "business-suite" || m.industry !== (industryId === "BEVERAGE_WATER_MANUFACTURING" ? "water-drinks-manufacturing" : packageName) || !/^[a-f0-9]{32}$/.test(String(m.id)) || typeof m.version !== "string" || !isSemver(m.version) || typeof m.minimumCoreVersion !== "string" || !isSemver(m.minimumCoreVersion) || m.os !== "windows" && m.os !== "macos" || m.arch !== "x64" && m.arch !== "arm64" || m.channel !== "beta" && m.channel !== "stable" || typeof m.filename !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.tar\.gz$/.test(m.filename) || typeof m.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(m.sha256) || typeof m.size !== "number" || !Number.isSafeInteger(m.size) || m.size < 1 || m.size > MAX_PACKAGE_BYTES) return null;
    if (industryId === "BEVERAGE_WATER_MANUFACTURING" && !isBackendDescriptor(m.backendRuntime, m.os === "windows" ? "win32" : "darwin", m.arch)) return null;
    return {
      schemaVersion: 1,
      industryId,
      industryName,
      description: typeof m.notes === "string" ? m.notes : "",
      packageName,
      version: m.version,
      minimumCoreVersion: m.minimumCoreVersion,
      releaseDate: "",
      releaseChannel: m.channel === "beta" ? "preview" : "stable",
      availability: "available",
      migrationVersion,
      entryPoint: "index.html",
      backendEntryPoint: "migrations/README.md",
      assets: [{
        operatingSystem: m.os,
        architecture: m.arch,
        downloadUrl: SERVER_ORIGIN + "/v1/packages/" + m.id,
        packageSizeBytes: m.size,
        sha256: m.sha256,
        archiveFormat: "tar.gz"
      }],
      signature: sig,
      serverEnvelope: envelope
    };
  } catch {
    return null;
  }
}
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
    return (await this.discoverPackages()).packages;
  }
  async discoverPackages() {
    if (this.options.releaseApiUrl) {
      try {
        const packages2 = await this.legacyPackages();
        return { packages: packages2, statuses: Object.fromEntries(Object.keys(SERVER_INDUSTRIES).map((id) => [id, packages2.some((item) => item.industryId === id) ? { status: "available" } : { status: "unpublished" }])) };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { packages: [], statuses: Object.fromEntries(Object.keys(SERVER_INDUSTRIES).map((id) => [id, { status: "network-error", message }])) };
      }
    }
    const industryIds = Object.keys(SERVER_INDUSTRIES);
    const statuses = {};
    const results = await Promise.allSettled(industryIds.map(async (industryId) => {
      const url = new URL("/v1/check", SERVER_ORIGIN);
      url.search = new URLSearchParams({ application: "business-suite", industry: industryId === "BEVERAGE_WATER_MANUFACTURING" ? "water-drinks-manufacturing" : SERVER_INDUSTRIES[industryId][0], version: "0.0.0", coreVersion: this.options.coreVersion, channel: "beta", os: this.osName(), arch: this.archName() }).toString();
      const response = await fetchWithRetry(this.options.fetchImpl ?? fetch, url.toString(), { redirect: "error" });
      console.info(`[industry-discovery] ${industryId} HTTP ${response.status} core=${this.options.coreVersion} platform=${this.osName()} arch=${this.archName()}`);
      if (!response.ok) throw new Error(`Industry update service request failed (HTTP ${response.status}).`);
      const body = JSON.parse((await readBoundedResponse(response, MAX_MANIFEST_BYTES)).toString("utf8"));
      if (body.update === null) {
        const result = await this.probeIndustryAvailability(industryId);
        statuses[industryId] = result;
        const status = result.status;
        console.info(`[industry-discovery] ${industryId}: ${status}`);
        return null;
      }
      const manifest = serverManifest(body.update, industryId, this.options.stagingPublicKey);
      if (!manifest) {
        statuses[industryId] = { status: "verification-failed", message: "Signature or release metadata verification failed." };
        throw new Error("Invalid signed industry release: signature or metadata verification failed.");
      }
      if (!manifest.assets.some((asset) => this.isCompatible(manifest, asset))) {
        statuses[industryId] = { status: "incompatible", message: "The release does not support this Suite version or platform." };
        throw new Error("Industry release is incompatible with this Suite version or platform.");
      }
      statuses[industryId] = { status: "available" };
      console.info(`[industry-discovery] ${industryId}: verified v${manifest.version}`);
      return manifest;
    }));
    results.forEach((result, index) => {
      if (result.status === "rejected") {
        const message = result.reason instanceof Error ? result.reason.message : String(result.reason);
        statuses[industryIds[index]] ??= { status: "network-error", message };
        console.error(`[industry-discovery] ${industryIds[index]}:`, message);
      }
    });
    const packages = results.flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []);
    const legacy = await this.legacyPackages().catch(() => []);
    for (const item of legacy) {
      if (item.industryId === "BUILDERS_STOCK_MANAGEMENT") continue;
      if (!packages.some((p) => p.industryId === item.industryId)) packages.push(item);
      statuses[item.industryId] = { status: "available" };
    }
    const filteredPackages = packages.filter((m) => m.industryId !== "SCHOOL_MANAGEMENT" || !this.options.schoolBaseline || compareVersions(m.version, this.options.schoolBaseline) > 0);
    return { packages: filteredPackages, statuses };
  }
  async probeIndustryAvailability(industryId) {
    const combinations = [
      ["windows", "x64"],
      ["macos", "x64"],
      ["macos", "arm64"]
    ];
    let probeFailed = false;
    for (const [os, arch] of combinations) {
      const url = new URL("/v1/check", SERVER_ORIGIN);
      url.search = new URLSearchParams({
        application: "business-suite",
        industry: industryId === "BEVERAGE_WATER_MANUFACTURING" ? "water-drinks-manufacturing" : SERVER_INDUSTRIES[industryId][0],
        version: "0.0.0",
        coreVersion: "9999.9999.9999",
        channel: "beta",
        os,
        arch
      }).toString();
      try {
        const response = await fetchWithRetry(this.options.fetchImpl ?? fetch, url.toString(), { redirect: "error" });
        if (!response.ok) throw new Error(`Industry update service request failed (HTTP ${response.status}).`);
        const body = JSON.parse((await readBoundedResponse(response, MAX_MANIFEST_BYTES)).toString("utf8"));
        if (body.update === null) continue;
        if (!serverManifest(body.update, industryId, this.options.stagingPublicKey)) {
          return { status: "verification-failed", message: "A release exists, but its signature or metadata could not be verified." };
        }
        return { status: "incompatible", message: "A release exists, but it does not support this Suite version or platform." };
      } catch (error) {
        probeFailed = true;
        console.error(`[industry-discovery] ${industryId} compatibility probe ${os}/${arch}:`, error instanceof Error ? error.message : String(error));
      }
    }
    return probeFailed ? { status: "network-error", message: "Could not confirm whether a compatible industry release exists. Check the connection and retry." } : { status: "unpublished" };
  }
  async legacyPackages() {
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
      const packageName = industryId === "SCHOOL_MANAGEMENT" ? "school-management" : industryId === "BLOCK_FACTORY_MANUFACTURING" ? "block-factory" : industryId === "BUILDERS_STOCK_MANAGEMENT" ? "builders-stock" : industryId === "BEVERAGE_WATER_MANUFACTURING" ? "drinks-manufacturing" : null;
      if (!packageName || !isSemver(installedVersion)) return false;
      const directory = join(this.packageRoot, packageName, installedVersion);
      if (resolve(entryPoint) !== join(directory, "index.html") || await realpath(entryPoint) !== join(await realpath(this.packageRoot), packageName, installedVersion, "index.html") || !(await stat(entryPoint)).isFile()) return false;
      const descriptor = JSON.parse(await readFile(join(directory, "industry-package.json"), "utf8"));
      if (descriptor.industryId !== industryId || descriptor.version !== installedVersion || descriptor.entryPoint !== "index.html") return false;
      if (descriptor.minimumCoreVersion !== void 0 && (!isSemver(descriptor.minimumCoreVersion) || compareVersions(descriptor.minimumCoreVersion, this.options.coreVersion) > 0)) return false;
      const baseline = industryId === "SCHOOL_MANAGEMENT" && this.options.schoolBaseline;
      if (!baseline && industryId !== "BEVERAGE_WATER_MANUFACTURING") return true;
      if (baseline && compareVersions(installedVersion, baseline) <= 0) return false;
      const manifest = JSON.parse(await readFile(join(directory, ".verified-release.json"), "utf8"));
      return this.verifyManifest(manifest) && manifest.industryId === industryId && manifest.version === installedVersion && manifest.assets.some((asset) => this.isCompatible(manifest, asset));
    } catch {
      return false;
    }
  }
  /** Only signed server metadata can authorize an executable backend. */
  async verifiedBackend(directory, manifest) {
    const signedAsset = manifest.assets.find((asset) => this.isCompatible(manifest, asset));
    const descriptor = manifest.serverEnvelope?.manifest.backendRuntime ?? signedAsset?.backendRuntime;
    if (descriptor === void 0) return void 0;
    if (!this.verifyManifest(manifest)) throw new Error("Backend release signature verification failed.");
    if (!isBackendDescriptor(descriptor, this.options.platform, this.options.architecture)) throw new Error("Invalid backend descriptor");
    return resolveVerifiedBackend(directory, descriptor, this.options.platform, this.options.architecture);
  }
  async resolveInstalledBackend(industryId) {
    const installed = (await this.installedPackages()).find((item) => item.industryId === industryId);
    if (!installed) throw new Error("Industry package is not installed.");
    const directory = dirname(installed.entryPoint);
    const manifest = JSON.parse(await readFile(join(directory, ".verified-release.json"), "utf8"));
    if (!this.verifyManifest(manifest) || manifest.industryId !== industryId || manifest.version !== installed.version || !manifest.assets.some((asset) => this.isCompatible(manifest, asset))) {
      throw new Error("Installed backend release is not verified.");
    }
    return this.verifiedBackend(directory, manifest);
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
    const packageName = industryId === "SCHOOL_MANAGEMENT" ? "school-management" : industryId === "BLOCK_FACTORY_MANUFACTURING" ? "block-factory" : industryId === "BUILDERS_STOCK_MANAGEMENT" ? "builders-stock" : industryId === "BEVERAGE_WATER_MANUFACTURING" ? "drinks-manufacturing" : null;
    if (!packageName) throw new Error("Unsupported industry package");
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
    const allowedHosts = this.options.allowedDownloadHosts ?? /* @__PURE__ */ new Set([...ALLOWED_DOWNLOAD_HOSTS, new URL(SERVER_ORIGIN).hostname]);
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
      const backend = await this.verifiedBackend(staging, manifest);
      if (manifest.industryId === "BEVERAGE_WATER_MANUFACTURING" && !backend) throw new Error("Signed Beverage backend is required.");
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
        redirect: job.manifest.serverEnvelope ? "error" : "follow",
        signal: job.controller.signal
      });
      const finalUrl = new URL(response.url || job.asset.downloadUrl);
      const allowedHosts = this.options.allowedDownloadHosts ?? /* @__PURE__ */ new Set([...ALLOWED_DOWNLOAD_HOSTS, new URL(SERVER_ORIGIN).hostname]);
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
    if (manifest?.serverEnvelope) {
      const expected = serverManifest(manifest.serverEnvelope, manifest.industryId, this.options.stagingPublicKey);
      return expected !== null && canonicalIndustryJson(expected) === canonicalIndustryJson(manifest);
    }
    if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.assets) || !manifest.signature?.value) return false;
    const expectedPackage = manifest.industryId === "SCHOOL_MANAGEMENT" ? "school-management" : manifest.industryId === "BLOCK_FACTORY_MANUFACTURING" ? "block-factory" : manifest.industryId === "BUILDERS_STOCK_MANAGEMENT" ? "builders-stock" : manifest.industryId === "BEVERAGE_WATER_MANUFACTURING" ? "drinks-manufacturing" : null;
    if (!expectedPackage || manifest.packageName !== expectedPackage || !isSemver(manifest.version) || !isSemver(manifest.minimumCoreVersion) || manifest.entryPoint !== "index.html" || typeof manifest.backendEntryPoint !== "string" || manifest.backendEntryPoint.length > 200) return false;
    if (manifest.assets.some((asset) => !asset || !Number.isSafeInteger(asset.packageSizeBytes) || asset.packageSizeBytes <= 0 || asset.packageSizeBytes > MAX_PACKAGE_BYTES || !/^[a-f0-9]{64}$/i.test(asset.sha256) || asset.archiveFormat !== "tar.gz")) return false;
    if (manifest.industryId === "BEVERAGE_WATER_MANUFACTURING" && manifest.assets.some((asset) => {
      const platform = asset.operatingSystem === "windows" ? "win32" : asset.operatingSystem === "macos" ? "darwin" : "";
      return !asset.backendRuntime || !isBackendDescriptor(asset.backendRuntime, platform, asset.architecture);
    })) return false;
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
  const left = version$1(required);
  const right = version$1(current);
  return left && right ? compare(left, right) : 0;
}
function isSemver(value) {
  return /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(value);
}
function createUpdateAttemptTracker(directory) {
  const file = join(directory, "pending-attempt.json");
  return {
    read() {
      try {
        if (statSync(file).size > 512) return null;
        const attempt = JSON.parse(readFileSync(file, "utf8"));
        if (!attempt || typeof attempt.id !== "string" || typeof attempt.target !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(attempt.id) || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(attempt.target)) return null;
        return { id: attempt.id, target: attempt.target };
      } catch (error) {
        if (error instanceof SyntaxError || error.code === "ENOENT") return null;
        throw error;
      }
    },
    save(attempt) {
      mkdirSync(directory, { recursive: true, mode: 448 });
      writeFileSync(file + ".tmp", JSON.stringify(attempt), { encoding: "utf8", mode: 384, flush: true });
      renameSync(file + ".tmp", file);
    },
    clear() {
      rmSync(file, { force: true });
    }
  };
}
const stages = new Set("startup check_manifest check_feed download locate_installer reconfirm_manifest verify_installer_hashes backend_shutdown installer_handoff backend_recovery restart_health".split(" "));
const events = new Set("updater_initialized stage_started no_update update_available check_failed library_download_completed installer_hashes_verified handoff_requested installation_failed backend_recovered backend_recovery_failed restart_confirmed update_successful interrupted".split(" "));
const codes = new Set("UNKNOWN NETWORK HTTP_ERROR SIGNATURE_INVALID HASH_MISMATCH DISK_SPACE ACCESS_DENIED BACKEND_FAILURE HANDOFF_FAILURE HEALTH_FAILURE INVALID_METADATA".split(" "));
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const version = /^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$/;
const maxAge = 89 * 864e5;
function sanitize(row) {
  if (!row || typeof row.event_id !== "string" || !uuid.test(row.event_id) || typeof row.attempt_id !== "string" || !uuid.test(row.attempt_id) || typeof row.current_version !== "string" || !version.test(row.current_version) || row.target_version !== null && (typeof row.target_version !== "string" || !version.test(row.target_version)) || !stages.has(row.stage) || !events.has(row.event) || row.error_code !== null && !codes.has(row.error_code) || typeof row.occurred_at !== "string" || !Number.isFinite(Date.parse(row.occurred_at)) || Date.parse(row.occurred_at) < Date.now() - maxAge || Date.parse(row.occurred_at) > Date.now() + 864e5) return null;
  return {
    event_id: row.event_id,
    attempt_id: row.attempt_id,
    current_version: row.current_version,
    target_version: row.target_version,
    stage: row.stage,
    event: row.event,
    error_code: row.error_code,
    occurred_at: new Date(row.occurred_at).toISOString()
  };
}
function createUpdateReportQueue(directory) {
  const file = join(directory, "remote-events.json");
  const maxBytes = 1024 * 1024;
  const archive = file + ".corrupt";
  function read() {
    let size;
    let contents;
    try {
      size = statSync(file).size;
      if (size <= maxBytes) contents = readFileSync(file, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
    let rows;
    if (contents !== void 0) {
      try {
        rows = JSON.parse(contents);
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    if (Array.isArray(rows)) {
      return rows.map(sanitize).filter((row) => row !== null).slice(-500);
    }
    renameSync(file, archive);
    if (size > maxBytes) truncateSync(archive, maxBytes);
    return [];
  }
  function save(rows) {
    mkdirSync(directory, { recursive: true, mode: 448 });
    writeFileSync(file + ".tmp", JSON.stringify(rows), { encoding: "utf8", mode: 384, flush: true });
    renameSync(file + ".tmp", file);
  }
  return {
    enqueue(input) {
      const row = sanitize({ ...input, event_id: randomUUID(), occurred_at: (/* @__PURE__ */ new Date()).toISOString() });
      if (!row) return false;
      const rows = read();
      rows.push(row);
      save(rows.slice(-500));
      return true;
    },
    peek() {
      return read().slice(0, 20);
    },
    acknowledge(ids) {
      const accepted = new Set(ids);
      save(read().filter((row) => !accepted.has(row.event_id)));
    }
  };
}
function classifyUpdateFailure(error, stage) {
  const direct = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  const cause = error && typeof error === "object" && "cause" in error ? error.cause : void 0;
  const nested = cause && typeof cause === "object" && "code" in cause ? String(cause.code) : "";
  const code = direct || nested;
  if (code === "INVALID_METADATA") return { code: "INVALID_METADATA", message: "The update service returned invalid metadata. Contact Yenkasa support." };
  const message = error instanceof Error ? error.message : "";
  if (code === "ERR_UPDATER_INVALID_SIGNATURE")
    return { code: "SIGNATURE_INVALID", message: "Windows could not verify the installer signature or expected publisher. Contact Yenkasa support; do not bypass Windows security." };
  if (message === "The release signature could not be verified.")
    return { code: "SIGNATURE_INVALID", message: "The signed update manifest could not be verified. Contact Yenkasa support." };
  if (code === "ERR_CHECKSUM_MISMATCH" || code === "ERR_UPDATER_CHECKSUM_MISMATCH" || message === "The downloaded installer does not match the authenticated release hashes." || message === "The downloaded installer size does not match the authenticated release.")
    return { code: "HASH_MISMATCH", message: "The downloaded installer failed integrity verification. Check again to retry." };
  if (code === "ENOSPC") return { code: "DISK_SPACE", message: "There is insufficient disk space for the update. Free some space and retry." };
  if (code === "EACCES" || code === "EPERM") return { code: "ACCESS_DENIED", message: "Windows denied access during the update. Contact your administrator or Yenkasa support." };
  if (stage === "backend_shutdown" || stage === "backend_recovery")
    return { code: "BACKEND_FAILURE", message: "The local service could not be prepared or recovered. Contact Yenkasa support if the application is unavailable." };
  if (stage === "installer_handoff")
    return { code: "HANDOFF_FAILURE", message: "The installer could not be started. Check again to retry." };
  if (["ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT"].includes(code) || error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name))
    return { code: "NETWORK", message: "The update connection failed or timed out. Check your connection and retry." };
  if (/^HTTP_ERROR_[45][0-9]{2}$/.test(code) || message === "Could not reach the update service.")
    return { code: "HTTP_ERROR", message: "The update service returned an error. Check again later." };
  return { code: "UNKNOWN", message: "The update could not be completed. Check again to retry or contact Yenkasa support." };
}
function safeDiagnostic(value) {
  const raw = value instanceof Error ? value.message : typeof value === "string" ? value : "";
  return raw.slice(0, 8192).replace(/https?:\/\/[^\s"'<>]+/gi, "[url]").replace(/(?:Bearer\s+|(?:token|password|authorization|api[_-]?key|secret)\s*[:=]\s*)[^\s,;]+/gi, "[credential]").replace(/[A-Za-z]:\\Users\\[^\\\s]+/gi, "[user-home]").replace(/[\r\n\x00-\x1f]/g, " ").slice(0, 1200);
}
function createUpdateDiagnostics(directory, current, maxBytes = 1024 * 1024) {
  const file = join(directory, "updater.jsonl");
  let attempt = randomUUID();
  let warned = false;
  function record(event, stage, target, error) {
    try {
      mkdirSync(directory, { recursive: true, mode: 448 });
      const line = JSON.stringify({
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        attempt,
        current,
        target,
        event,
        stage,
        ...error === void 0 ? {} : { detail: safeDiagnostic(error) }
      }) + "\n";
      let size = 0;
      try {
        size = statSync(file).size;
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
      if (size + Buffer.byteLength(line) > maxBytes) {
        rmSync(file + ".1", { force: true });
        if (size) renameSync(file, file + ".1");
      }
      appendFileSync(file, line, { encoding: "utf8", mode: 384, flush: true });
    } catch {
      if (!warned) {
        warned = true;
        console.warn("[updater] diagnostic journal unavailable");
      }
    }
  }
  return { record, begin() {
    attempt = randomUUID();
  } };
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
function invalidMetadata() {
  return Object.assign(new Error("The update service returned invalid metadata."), { code: "INVALID_METADATA" });
}
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
async function checkUpdate(current, target = { os: "windows", arch: "x64" }) {
  const url = new URL("/v1/check", apiBase);
  url.search = new URLSearchParams({ application: "business-suite", version: current, channel: "beta", os: target.os, arch: target.arch }).toString();
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15e3) });
  if (!response.ok) throw new Error("Could not reach the update service.");
  let raw;
  try {
    raw = await response.json();
  } catch {
    throw invalidMetadata();
  }
  if (!isObject(raw) || !("update" in raw)) throw invalidMetadata();
  if (raw.update !== null && (!isObject(raw.update) || !isObject(raw.update.manifest) || !isObject(raw.update.signature))) throw invalidMetadata();
  const body = raw;
  const { update } = body;
  if (update === null) return null;
  const { manifest: m, signature: s } = update;
  if (!m || s?.algorithm !== "Ed25519" || s.keyId !== keyId || typeof s.value !== "string" || !verify(null, Buffer.from(canonicalJson(m)), key, Buffer.from(s.value, "base64"))) {
    throw new Error("The release signature could not be verified.");
  }
  const installed = version$1(current);
  const next = version$1(m.version);
  if (m.schemaVersion !== 1 || m.environment !== "staging" || m.application !== "business-suite" || m.industry !== "" || m.os !== target.os || m.arch !== target.arch || m.channel !== "beta" || !installed || !next || compare(next, installed) <= 0 || !/^[a-f0-9]{32}$/.test(m.id) || typeof m.sha256 !== "string" || !sha256.test(m.sha256) || target.os === "windows" && (!sha512Base64.test(m.sha512) || Buffer.from(m.sha512, "base64").toString("base64") !== m.sha512) || typeof m.filename !== "string" || !(target.os === "macos" ? /^[A-Za-z0-9][A-Za-z0-9._-]{0,135}\.pkg$/ : /^[A-Za-z0-9][A-Za-z0-9._-]{0,135}\.exe$/i).test(m.filename) || !Number.isSafeInteger(m.size) || m.size < 1 || m.size > 512 * 1024 * 1024 || typeof m.notes !== "string" || m.notes.length > 2e4) {
    throw new Error("The signed release is incompatible with this installation.");
  }
  return m;
}
function assertFeedMatches(release, info) {
  if (!isObject(info) || typeof info.version !== "string" || !Array.isArray(info.files) || !info.files.every((file) => isObject(file) && typeof file.url === "string" && typeof file.sha512 === "string" && (file.size === void 0 || typeof file.size === "number"))) throw invalidMetadata();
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
  let fileName;
  try {
    fileName = decodeURIComponent(url.pathname.slice(url.pathname.lastIndexOf("/") + 1));
  } catch {
    throw invalidMetadata();
  }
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
  if (sha256Hash.digest("hex") !== release.sha256 || release.os !== "macos" && sha512Hash.digest("base64") !== release.sha512) {
    throw new Error("The downloaded installer does not match the authenticated release hashes.");
  }
}
async function downloadMacPackage(current, release, cache, progress) {
  if (release.os !== "macos" || release.arch !== "x64" && release.arch !== "arm64" || !/^[a-f0-9]{32}$/.test(release.id) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,135}\.pkg$/.test(release.filename)) throw invalidMetadata();
  const target = { os: "macos", arch: release.arch };
  const fresh = await checkUpdate(current, target);
  if (!fresh || canonicalJson(fresh) !== canonicalJson(release)) throw new Error("The authenticated release changed before download.");
  await mkdir(cache, { recursive: true, mode: 448 });
  const directory = await mkdtemp(join(cache, "pkg-"));
  const partial = join(directory, "download.partial");
  const destination = join(directory, release.filename);
  try {
    const response = await fetch(new URL("/v1/packages/" + release.id, apiBase), {
      redirect: "error",
      signal: AbortSignal.timeout(15 * 60 * 1e3)
    });
    if (!response.ok || !response.body) throw new Error("Could not download the authenticated package.");
    const reader = response.body.getReader();
    const file = await open(partial, "wx", 384);
    let received = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > release.size) throw new Error("The package exceeds its authenticated size.");
        let offset = 0;
        while (offset < value.byteLength) {
          const { bytesWritten } = await file.write(value, offset, value.byteLength - offset);
          if (!bytesWritten) throw new Error("Could not write the package.");
          offset += bytesWritten;
        }
        progress(Math.min(99, received / release.size * 100));
      }
      await file.sync();
    } finally {
      try {
        await reader.cancel();
      } finally {
        await file.close();
      }
    }
    await verifyDownloadedInstaller(partial, release);
    const confirmed = await checkUpdate(current, target);
    if (!confirmed || canonicalJson(confirmed) !== canonicalJson(release)) throw new Error("The authenticated release changed during download.");
    await rename(partial, destination);
    progress(100);
    return destination;
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}
const { autoUpdater } = updater;
function registerUpdater(options) {
  const current = app.getVersion();
  const mac = process.platform === "darwin" && (process.arch === "x64" || process.arch === "arm64");
  const supported = app.isPackaged && (mac || process.platform === "win32" && process.arch === "x64");
  const target = mac ? { os: "macos", arch: process.arch === "arm64" ? "arm64" : "x64" } : void 0;
  let state = { current, phase: "unavailable" };
  let screen;
  let busy = false;
  let quitting = false;
  let release = null;
  let feedInfo;
  const diagnosticDirectory = join(app.getPath("userData"), "logs", "updates");
  const diagnostics = createUpdateDiagnostics(diagnosticDirectory, current);
  const remoteQueue = supported ? createUpdateReportQueue(diagnosticDirectory) : void 0;
  const attemptTracker = supported ? createUpdateAttemptTracker(diagnosticDirectory) : void 0;
  let attemptId = randomUUID();
  function report(event, errorCode = null, target2 = release?.version ?? null) {
    try {
      return remoteQueue?.enqueue({
        attempt_id: attemptId,
        current_version: current,
        target_version: target2,
        stage,
        event,
        error_code: errorCode
      });
    } catch {
      console.warn("[updater] diagnostic queue unavailable");
      return false;
    }
  }
  function track(action) {
    try {
      action();
    } catch {
      console.warn("[updater] attempt marker unavailable");
    }
  }
  let stage = "startup";
  let lastProgress = -10;
  const record = (event, error) => diagnostics.record(event, stage, release?.version, error);
  const advance = (next) => {
    stage = next;
    record("stage_started");
    report("stage_started");
  };
  record("updater_initialized");
  report("updater_initialized");
  if (!mac) {
    autoUpdater.logger = {
      info: (message) => record("library_info", message),
      warn: (message) => record("library_warning", message),
      error: (message) => record("library_error", message),
      debug: () => {
      }
    };
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.channel = "beta";
  }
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
  if (!mac) {
    autoUpdater.on("checking-for-update", () => publish({ phase: "checking" }));
    autoUpdater.on("download-progress", (progress) => {
      if (progress.percent >= lastProgress + 10 || progress.percent === 100) {
        lastProgress = progress.percent;
        record("download_progress", String(Math.floor(progress.percent)) + "%");
      }
      if (release) publish({ phase: "downloading", release, percent: progress.percent });
    });
    autoUpdater.on("update-downloaded", () => {
      record("library_download_completed");
      report("library_download_completed");
      if (release) publish({ phase: "verifying", release });
    });
    autoUpdater.on("error", (error) => {
      record("library_error_event", error);
      console.error("[updater] Electron Updater error", error);
      publish({ phase: "error", message: "The update could not be completed. Business Suite remains available." });
    });
  }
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
    diagnostics.begin();
    attemptId = randomUUID();
    advance("check_manifest");
    publish({ phase: "checking" });
    try {
      if (manual) await show();
      const authenticated = target ? await checkUpdate(current, target) : await checkUpdate(current);
      if (!authenticated) {
        record("no_update");
        report("no_update");
        publish({ phase: "current" });
        return;
      }
      if (!mac) {
        advance("check_feed");
        const result = await autoUpdater.checkForUpdates();
        if (!result?.isUpdateAvailable) {
          throw new Error("The authenticated release is absent from the Electron Updater feed.");
        }
        assertFeedMatches(authenticated, result.updateInfo);
        feedInfo = result.updateInfo;
      }
      release = authenticated;
      record("update_available");
      report("update_available");
      const displayRelease = { version: authenticated.version, notes: authenticated.notes, size: authenticated.size };
      publish({ phase: "available", release: displayRelease });
      if (!manual) await show();
    } catch (error) {
      const failure = classifyUpdateFailure(error, stage);
      record("check_failed", error);
      report("check_failed", failure.code);
      record("failure_code", failure.code);
      console.error("[updater] update check failed", error);
      publish({ phase: "error", message: failure.message });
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
    if (event.sender !== screen?.webContents || event.senderFrame !== screen.webContents.mainFrame || !supported || busy || !release || !mac && !feedInfo || state.phase !== "available") return;
    busy = true;
    const selected = release;
    const displayRelease = { version: selected.version, notes: selected.notes, size: selected.size };
    let backendPreparationStarted = false;
    let macPackage;
    let macHandoff = false;
    track(() => attemptTracker?.save({ id: attemptId, target: selected.version }));
    try {
      publish({ phase: "downloading", release: displayRelease, percent: 0 });
      lastProgress = -10;
      advance("download");
      const downloaded = mac ? [await downloadMacPackage(current, selected, join(app.getPath("userData"), "update-packages"), (percent) => publish({ phase: "downloading", release: displayRelease, percent }))] : await autoUpdater.downloadUpdate();
      if (mac) macPackage = downloaded[0];
      advance("locate_installer");
      publish({ phase: "verifying", release: displayRelease });
      const installer = downloaded.find((path) => mac ? /\.pkg$/.test(path) : /\.exe$/i.test(path));
      if (!installer) throw new Error("The updater did not return an installer.");
      advance("reconfirm_manifest");
      const confirmed = target ? await checkUpdate(current, target) : await checkUpdate(current);
      if (!confirmed || canonicalJson(confirmed) !== canonicalJson(selected)) {
        throw new Error("The authenticated release changed during download.");
      }
      if (!mac && feedInfo) assertFeedMatches(confirmed, feedInfo);
      advance("verify_installer_hashes");
      await verifyDownloadedInstaller(installer, confirmed);
      record("installer_hashes_verified");
      report("installer_hashes_verified");
      publish({ phase: "installing", release: displayRelease });
      backendPreparationStarted = true;
      advance("backend_shutdown");
      await options.beforeInstall();
      quitting = true;
      advance("installer_handoff");
      if (mac) {
        await promisify(execFile)("/usr/bin/open", ["-a", "/System/Library/CoreServices/Installer.app", installer], { timeout: 15e3 });
        macHandoff = true;
        record("handoff_requested");
        report("handoff_requested");
        app.quit();
        return;
      }
      let handoffError;
      const captureHandoffError = (error) => {
        handoffError = error;
      };
      autoUpdater.once("error", captureHandoffError);
      try {
        autoUpdater.quitAndInstall(false, true);
      } finally {
        autoUpdater.removeListener("error", captureHandoffError);
      }
      if (handoffError) throw handoffError;
      record("handoff_requested");
      report("handoff_requested");
    } catch (error) {
      if (macPackage && !macHandoff) {
        const directory = dirname(macPackage);
        const cache = join(app.getPath("userData"), "update-packages");
        if (dirname(directory) === cache && /^pkg-[A-Za-z0-9]+$/.test(directory.slice(cache.length + 1))) {
          try {
            await rm(directory, { recursive: true, force: true });
          } catch {
            console.warn("[updater] package cleanup failed");
          }
        }
      }
      track(() => attemptTracker?.clear());
      const failure = classifyUpdateFailure(error, stage);
      record("installation_failed", error);
      report("installation_failed", failure.code);
      record("failure_code", failure.code);
      quitting = false;
      console.error("[updater] installation failed", error);
      let recoveryFailed = false;
      if (backendPreparationStarted && options.ownsBackend()) {
        try {
          advance("backend_recovery");
          await options.recover();
          record("backend_recovered");
          report("backend_recovered");
        } catch (recoveryError) {
          recoveryFailed = true;
          record("backend_recovery_failed", recoveryError);
          report("backend_recovery_failed", "BACKEND_FAILURE");
          record("failure_code", "BACKEND_FAILURE");
          console.error("[updater] backend recovery failed", recoveryError);
        }
      }
      publish({ phase: "error", release: displayRelease, message: recoveryFailed ? "The update failed and the local service could not restart. Reopen Business Suite." : failure.message });
      busy = false;
    }
  });
  return {
    check: () => check(true),
    async startup() {
      if (!supported) return;
      track(() => {
        const pending = attemptTracker?.read();
        if (!pending) return;
        attemptId = pending.id;
        stage = "restart_health";
        const event = current === pending.target ? "restart_confirmed" : "interrupted";
        if (report(event, null, pending.target)) attemptTracker?.clear();
      });
      await check(false);
    }
  };
}
const legacyDatabaseName = "yenkasa-local.db";
function validateLocalDatabaseName(input) {
  const name = typeof input === "string" ? input.trim() : "";
  if (!/^[a-z0-9][a-z0-9_-]{0,62}\.(db|sqlite|sqlite3)$/i.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name) || name.toLowerCase() === legacyDatabaseName) {
    throw new Error("Choose a local filename such as my_business.db. Use letters, numbers, hyphens or underscores.");
  }
  return name;
}
function contained(root, path) {
  const rel = relative(root, path);
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`);
}
class WorkspaceManager {
  constructor(root) {
    this.root = root;
    mkdirSync(root, { recursive: true });
    this.file = join(root, "workspaces.json");
    this.registry = existsSync(this.file) ? JSON.parse(readFileSync(this.file, "utf8")) : { schemaVersion: 1, activeId: null, workspaces: [] };
    if (this.registry.schemaVersion !== 1 || !Array.isArray(this.registry.workspaces)) throw new Error("Unsupported workspace registry.");
    const ids = /* @__PURE__ */ new Set();
    const directories = /* @__PURE__ */ new Set();
    for (const workspace of this.registry.workspaces) {
      const directory = this.path(workspace).toLowerCase();
      if (!/^[a-z0-9-]{1,128}$/i.test(workspace.id) || ids.has(workspace.id.toLowerCase()) || directories.has(directory)) {
        throw new Error("Duplicate or invalid workspace registry entries require recovery.");
      }
      this.databaseName(workspace);
      ids.add(workspace.id.toLowerCase());
      directories.add(directory);
    }
    if (this.registry.activeId && !this.get(this.registry.activeId)) throw new Error("Active workspace is missing.");
  }
  registry;
  file;
  list() {
    return structuredClone(this.registry.workspaces);
  }
  get(id) {
    return this.list().find((item) => item.id === id);
  }
  active() {
    return this.registry.activeId ? this.get(this.registry.activeId) : void 0;
  }
  forIndustry(industryId) {
    const active = this.active();
    if (active?.industryId === industryId) return active;
    const matches = this.list().filter((item) => item.industryId === industryId);
    if (matches.length > 1) throw new Error("Choose a specific organization from Available Databases.");
    return matches[0];
  }
  path(workspace) {
    const path = resolve(this.root, workspace.directory);
    if (!contained(this.root, path)) throw new Error("Invalid workspace directory.");
    if (existsSync(path) && !contained(realpathSync(this.root), realpathSync(path))) throw new Error("Invalid workspace directory.");
    return path;
  }
  databaseName(workspace) {
    return workspace.localDatabaseName === void 0 ? legacyDatabaseName : validateLocalDatabaseName(workspace.localDatabaseName);
  }
  databasePath(workspace) {
    const root = this.path(workspace);
    const path = join(root, "data", this.databaseName(workspace));
    if (existsSync(join(root, "data")) && !contained(realpathSync(root), realpathSync(join(root, "data")))) {
      throw new Error("Invalid workspace database location.");
    }
    if (existsSync(path) && !lstatSync(path).isFile()) throw new Error("Invalid workspace database file.");
    return path;
  }
  adopt(industryId, directory, backupPath, id = randomUUID()) {
    const existing = this.list().find((item) => this.path(item) === resolve(this.root, directory));
    if (existing) {
      if (existing.industryId !== industryId) throw new Error("Workspace industry does not match its registry.");
      return existing;
    }
    if (!backupPath || !existsSync(backupPath)) throw new Error("A verified backup is required before adopting an existing workspace.");
    return this.register({ id, industryId, directory, createdAt: (/* @__PURE__ */ new Date()).toISOString(), backupPath });
  }
  allocate(industryId, localDatabaseName) {
    if (!/^[A-Z][A-Z0-9_]{1,80}$/.test(industryId)) throw new Error("Invalid industry identifier.");
    const id = randomUUID();
    return {
      id,
      industryId,
      directory: `workspaces/${id}`,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      localDatabaseName: validateLocalDatabaseName(localDatabaseName)
    };
  }
  register(workspace) {
    const directory = this.path(workspace);
    if (!/^[a-z0-9-]{1,128}$/i.test(workspace.id) || this.list().some((item) => item.id.toLowerCase() === workspace.id.toLowerCase() || this.path(item).toLowerCase() === directory.toLowerCase())) {
      throw new Error("This workspace identity or directory is already registered.");
    }
    if (workspace.localDatabaseName && !existsSync(this.databasePath(workspace))) throw new Error("The workspace database has not been created.");
    this.save({ ...this.registry, workspaces: [...this.registry.workspaces, workspace] });
    return workspace;
  }
  setDatabaseName(id, name, backupPath) {
    const workspace = this.get(id);
    if (!workspace) throw new Error("The workspace is no longer registered.");
    const update = { ...workspace, localDatabaseName: name === void 0 ? void 0 : validateLocalDatabaseName(name), backupPath };
    if (!existsSync(this.databasePath(update))) throw new Error("The selected local database is missing.");
    this.save({ ...this.registry, workspaces: this.registry.workspaces.map((item) => item.id === id ? update : item) });
    return update;
  }
  activate(workspace) {
    this.setActive(workspace);
  }
  setActive(workspace) {
    if (workspace && !this.get(workspace.id)) throw new Error("The workspace is not registered.");
    this.save({ ...this.registry, activeId: workspace?.id ?? null });
  }
  save(registry) {
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    writeFileSync(temporary, JSON.stringify(registry, null, 2), { mode: 384, flag: "wx", flush: true });
    renameSync(temporary, this.file);
    this.registry = registry;
  }
}
const independentIndustry = "BEVERAGE_WATER_MANUFACTURING";
function assertRuntimeEndpoint(endpoint, workspace) {
  if (!Number.isInteger(endpoint.port) || endpoint.port < 1 || endpoint.port > 65535) {
    throw new Error("Invalid runtime port");
  }
  if (!workspace.id || !workspace.industryId || endpoint.workspaceId !== workspace.id || endpoint.industryId !== workspace.industryId) {
    throw new Error("Runtime workspace identity mismatch");
  }
}
class SuiteAuthorityRuntime {
  constructor(process2, environment, timeoutMs = 6e4) {
    this.process = process2;
    this.environment = environment;
    this.timeoutMs = timeoutMs;
  }
  owned = false;
  async start(workspace) {
    if (this.owned) throw new Error("Authority process already owned");
    const credential = this.environment.YENKASA_IDENTITY_AUTHORITY_TOKEN;
    if (!credential || !/^[a-f0-9]{64}$/.test(credential)) throw new Error("Invalid authority credential");
    this.owned = true;
    const port = await this.process.launch(workspace, { YENKASA_IDENTITY_AUTHORITY_TOKEN: credential });
    const endpoint = { port, workspaceId: workspace.id, industryId: workspace.industryId };
    assertRuntimeEndpoint(endpoint, workspace);
    const deadline = Date.now() + this.timeoutMs;
    while (Date.now() < deadline) {
      try {
        const response = await fetch("http://127.0.0.1:" + port + "/internal/industry/identity/health", {
          headers: { Authorization: "Bearer " + credential },
          redirect: "error",
          signal: AbortSignal.timeout(1e3)
        });
        if (response.ok) {
          const health = await response.json();
          assertRuntimeEndpoint(health, workspace);
          if (health.port !== port) throw new Error("Authority port mismatch");
          return health;
        }
      } catch {
      }
      await new Promise((resolve2) => setTimeout(resolve2, 100));
    }
    throw new Error("Suite authority readiness timeout");
  }
  async stop() {
    if (!this.owned) return;
    await this.process.stop();
    this.owned = false;
  }
}
class IndustryAuthorityContext {
  constructor(workspaceId) {
    this.workspaceId = workspaceId;
    if (!workspaceId.trim()) throw new Error("Workspace identity required");
  }
  credential = randomBytes(32).toString("hex");
  port;
  closed = false;
  assertWorkspace(workspaceId) {
    if (this.closed || workspaceId !== this.workspaceId) throw new Error("Identity authority context unavailable");
  }
  authorityEnvironment(workspaceId) {
    this.assertWorkspace(workspaceId);
    return { YENKASA_IDENTITY_AUTHORITY_TOKEN: this.credential };
  }
  bindPort(workspaceId, port) {
    this.assertWorkspace(workspaceId);
    if (this.port !== void 0 || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid authority port binding");
    this.port = port;
  }
  runtimeEnvironment(workspaceId) {
    this.assertWorkspace(workspaceId);
    if (this.port === void 0) throw new Error("Identity authority not ready");
    return { YENKASA_IDENTITY_AUTHORITY_TOKEN: this.credential, YENKASA_IDENTITY_AUTHORITY_PORT: String(this.port) };
  }
  close() {
    this.closed = true;
    this.port = void 0;
  }
}
class PairedIndustryRuntime {
  constructor(authorityFactory, runtimeFactory) {
    this.authorityFactory = authorityFactory;
    this.runtimeFactory = runtimeFactory;
  }
  context;
  authority;
  runtime;
  active = false;
  get ready() {
    return this.active;
  }
  async start(workspace) {
    if (this.context) throw new Error("Runtime pair already owned");
    const context = new IndustryAuthorityContext(workspace.id);
    this.context = context;
    try {
      this.authority = this.authorityFactory(context.authorityEnvironment(workspace.id));
      const endpoint = await this.authority.start(workspace);
      assertRuntimeEndpoint(endpoint, workspace);
      context.bindPort(workspace.id, endpoint.port);
      this.runtime = this.runtimeFactory(context.runtimeEnvironment(workspace.id));
      const result = await this.runtime.start(workspace);
      assertRuntimeEndpoint(result, workspace);
      if (result.port === endpoint.port) throw new Error("Runtime port collision");
      this.active = true;
      return result;
    } catch (error) {
      try {
        await this.stop();
      } catch (cleanup) {
        throw new AggregateError([error, cleanup], "Runtime pair startup and cleanup failed");
      }
      throw error;
    }
  }
  async testCloudConnection(payload) {
    if (!this.active || !this.context) throw new Error("Identity authority unavailable");
    const env = this.context.runtimeEnvironment(this.context.workspaceId);
    return fetch("http://127.0.0.1:" + env.YENKASA_IDENTITY_AUTHORITY_PORT + "/api/cloud/test", {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + env.YENKASA_IDENTITY_AUTHORITY_TOKEN, "X-Cloud-Test": "true" },
      body: JSON.stringify(payload)
    });
  }
  async auth(operation, payload) {
    const runtime = this.runtime;
    if (!runtime?.auth) throw new Error("Authentication runtime unavailable");
    return runtime.auth(operation, payload);
  }
  async setup(operation, payload, ownerSession) {
    const runtime = this.runtime;
    if (!runtime?.setup) throw new Error("Setup runtime unavailable");
    return runtime.setup(operation, payload, ownerSession);
  }
  async subscription(operation, payload, session2) {
    const runtime = this.runtime;
    if (!runtime?.subscription) throw new Error("Subscription runtime unavailable");
    return runtime.subscription(operation, payload, session2);
  }
  async catalog(operation, branchId, payload, session2) {
    const runtime = this.runtime;
    if (!this.ready || !runtime?.catalog) throw new Error("Catalog runtime unavailable");
    return runtime.catalog(operation, branchId, payload, session2);
  }
  async stop() {
    this.active = false;
    if (this.runtime) {
      await this.runtime.stop();
      this.runtime = void 0;
    }
    if (this.authority) {
      await this.authority.stop();
      this.authority = void 0;
    }
    this.context?.close();
    this.context = void 0;
  }
}
class ExecutableIndustryRuntime {
  constructor(resolveExecutable, timeoutMs = 3e4, authorityEnvironment, executableArgs = []) {
    this.resolveExecutable = resolveExecutable;
    this.timeoutMs = timeoutMs;
    this.authorityEnvironment = authorityEnvironment;
    this.executableArgs = executableArgs;
  }
  child;
  connection;
  async start(workspace) {
    if (this.child) throw new Error("Runtime already owned");
    const executable = await this.resolveExecutable();
    if (!isAbsolute(executable) || !isAbsolute(workspace.dataDirectory)) throw new Error("Absolute runtime paths required");
    const token = randomBytes(32).toString("hex");
    const env = {};
    for (const [key2, value] of Object.entries(process.env)) {
      if (["PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE", "LANG", "LC_ALL"].includes(key2.toUpperCase())) env[key2] = value;
    }
    Object.assign(env, {
      YENKASA_WORKSPACE_ID: workspace.id,
      YENKASA_WORKSPACE_INDUSTRY: workspace.industryId,
      YENKASA_DATA_DIR: workspace.dataDirectory,
      YENKASA_INTERNAL_TOKEN: token
    });
    if (this.authorityEnvironment) {
      const { YENKASA_IDENTITY_AUTHORITY_TOKEN: credential, YENKASA_IDENTITY_AUTHORITY_PORT: port2 } = this.authorityEnvironment;
      if (!/^[a-f0-9]{64}$/.test(credential) || !/^\d{1,5}$/.test(port2) || Number(port2) < 1 || Number(port2) > 65535) throw new Error("Invalid authority environment");
      env.YENKASA_IDENTITY_AUTHORITY_TOKEN = credential;
      env.YENKASA_IDENTITY_AUTHORITY_PORT = port2;
    }
    const child = spawn(executable, this.executableArgs, { cwd: workspace.dataDirectory, env, shell: false, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    this.child = child;
    const lines = createInterface({ input: child.stdout });
    const deadline = Date.now() + this.timeoutMs;
    const port = await new Promise((resolve2, reject) => {
      const timer = setTimeout(() => reject(new Error("Runtime announcement timeout")), this.timeoutMs);
      const cleanup = () => {
        clearTimeout(timer);
        child.off("exit", exited);
      };
      const exited = () => {
        cleanup();
        reject(new Error("Runtime exited before readiness"));
      };
      child.once("exit", exited);
      child.on("error", (error) => {
        cleanup();
        reject(error);
      });
      lines.once("line", (line) => {
        cleanup();
        try {
          const value = JSON.parse(line).port;
          if (!Number.isInteger(value) || value < 1 || value > 65535) throw new Error("Invalid runtime port");
          resolve2(value);
        } catch (error) {
          reject(error);
        }
      });
    });
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error("Runtime exited before readiness");
      try {
        const response = await fetch("http://127.0.0.1:" + port + "/health", {
          headers: { Authorization: "Bearer " + token },
          redirect: "error",
          signal: AbortSignal.timeout(1e3)
        });
        if (response.ok) {
          const endpoint = await response.json();
          assertRuntimeEndpoint(endpoint, workspace);
          if (endpoint.port !== port) throw new Error("Runtime port mismatch");
          this.connection = { port, token };
          return endpoint;
        }
      } catch {
      }
      await new Promise((resolve2) => setTimeout(resolve2, 100));
    }
    throw new Error("Runtime readiness timeout");
  }
  async auth(operation, payload) {
    const connection = this.connection;
    if (!connection || !this.child || this.child.exitCode !== null || this.child.signalCode !== null) throw new Error("Runtime unavailable");
    if (!["login", "owner-login", "logout", "introspect", "activation-status", "activate-device"].includes(operation)) throw new Error("Invalid authentication operation");
    const response = await fetch(`http://127.0.0.1:${connection.port}/internal/auth/${operation}`, {
      method: "POST",
      headers: { Authorization: "Bearer " + connection.token, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(1e4)
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(typeof body?.detail === "string" ? body.detail : `Authentication request failed (${response.status})`);
    }
    return response.json();
  }
  async setup(operation, payload, ownerSession) {
    const connection = this.connection;
    if (!connection || !this.child || this.child.exitCode !== null || this.child.signalCode !== null) throw new Error("Runtime unavailable");
    if (![
      "status",
      "company",
      "owner",
      "owner-security",
      "owner-login",
      "owner-logout",
      "create-branch",
      "list-branches",
      "roles",
      "device",
      "list-staff",
      "create-staff"
    ].includes(operation)) throw new Error("Invalid setup operation");
    const response = await fetch(`http://127.0.0.1:${connection.port}/internal/setup/${operation}`, {
      method: "POST",
      headers: { Authorization: "Bearer " + connection.token, "Content-Type": "application/json", "X-Owner-Session": ownerSession },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(35e3)
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(typeof body?.detail === "string" ? body.detail : `Setup request failed (${response.status})`);
    }
    return response.json();
  }
  async subscription(operation, payload, session2) {
    const connection = this.connection;
    if (!connection || !this.child || this.child.exitCode !== null || this.child.signalCode !== null) throw new Error("Runtime unavailable");
    if (!["plans", "history", "entitlement", "complete-setup", "quote", "evidence"].includes(operation)) throw new Error("Invalid subscription operation");
    const branchId = payload && typeof payload === "object" && "branchId" in payload && typeof payload.branchId === "string" ? payload.branchId : "";
    const response = await fetch(`http://127.0.0.1:${connection.port}/internal/subscription/${operation}`, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + connection.token,
        "Content-Type": "application/json",
        "X-Industry-Session": session2,
        ...branchId ? { "X-Branch-ID": branchId } : {}
      },
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(35e3)
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(typeof body?.detail === "string" ? body.detail : "Subscription verification failed. Try again.");
    }
    return response.json();
  }
  async catalog(operation, branchId, payload, session2) {
    const connection = this.connection;
    if (!connection || !this.child || this.child.exitCode !== null || this.child.signalCode !== null) throw new Error("Runtime unavailable");
    if (!["list-products", "create-product", "list-materials", "create-material", "list-movements", "adjust-stock"].includes(operation)) {
      throw new Error("Invalid Beverage catalog operation");
    }
    const response = await fetch(`http://127.0.0.1:${connection.port}/internal/catalog/${operation}`, {
      method: "POST",
      headers: { Authorization: "Bearer " + connection.token, "Content-Type": "application/json", "X-Industry-Session": session2 },
      body: JSON.stringify({ branchId, payload }),
      redirect: "error",
      signal: AbortSignal.timeout(2e4)
    });
    if (!response.ok) {
      const message = await response.json().catch(() => null);
      throw new Error(typeof message?.detail === "string" ? message.detail : `Catalog request failed (${response.status})`);
    }
    return response.json();
  }
  async stop() {
    this.connection = void 0;
    const child = this.child;
    if (!child) return;
    if (child.pid === void 0 || child.exitCode !== null || child.signalCode !== null) {
      this.child = void 0;
      return;
    }
    await new Promise((resolve2, reject) => {
      const timer = setTimeout(() => {
        child.off("exit", exited);
        reject(new Error("Runtime shutdown timeout"));
      }, 9e4);
      const exited = () => {
        clearTimeout(timer);
        resolve2();
      };
      child.once("exit", exited);
      child.stdin?.end();
    });
    this.child = void 0;
  }
}
async function exportDocument(chooseDestination, createData, writeData) {
  const result = await chooseDestination();
  if (result.canceled || !result.filePath) return null;
  const data = await createData();
  await writeData(result.filePath, data);
  return result.filePath;
}
let localApi;
let localApiStopping;
let localApiPort = 8765;
let industryPackages;
let savingCloudConfig = false;
let shuttingDown = false;
let backendStoppedForQuit = false;
let updaterInstalling = false;
const loadedIndustryEntries = /* @__PURE__ */ new WeakMap();
const bundledSchool = "SCHOOL_MANAGEMENT";
function usesBundledSchool(industryId) {
  const core = version$1(app.getVersion());
  return industryId === bundledSchool && core !== null && compare(core, version$1("0.1.3")) >= 0;
}
function beverageDevelopmentEntry() {
  const directory = process.env.YENKASA_BEVERAGE_FRONTEND_DIR;
  return !app.isPackaged && directory ? join(resolve(directory), "index.html") : void 0;
}
ipcMain.on("desktop:release-info", (event) => {
  if (event.senderFrame === event.sender.mainFrame && BrowserWindow.fromWebContents(event.sender)) {
    const beverageEntry = beverageDevelopmentEntry();
    const beverageBackend = process.env.YENKASA_BEVERAGE_BACKEND_DIR;
    event.returnValue = {
      version: app.getVersion(),
      bundledSchool: usesBundledSchool(bundledSchool),
      beverageDevelopmentSource: Boolean(beverageEntry && existsSync(beverageEntry) && beverageBackend && existsSync(join(resolve(beverageBackend), "host_entry.py"))),
      apiBaseUrl: `http://127.0.0.1:${localApiPort}`
    };
  }
});
function cloudConfigPath() {
  const workspace = workspaces?.active();
  return join(workspace ? workspaces.path(workspace) : join(suiteDataPath, "launcher"), "cloud-database-config.json");
}
function readStoredCloudConfig(path = cloudConfigPath()) {
  try {
    const raw = JSON.parse(readFileSync(path, "utf8"));
    if (raw.databaseHost && raw.databaseUser && raw.databaseName) {
      return {
        projectUrl: raw.projectUrl ?? "",
        projectRef: raw.projectRef ?? "",
        databaseHost: raw.databaseHost,
        databasePort: Number(raw.databasePort ?? 5432),
        databaseName: raw.databaseName,
        databaseUser: raw.databaseUser,
        encryptedPassword: raw.encryptedPassword ?? ""
      };
    }
    if (!raw.databaseUrl) return null;
    const parsed = new URL(raw.databaseUrl.replace("postgresql+psycopg://", "postgresql://"));
    return {
      projectUrl: raw.projectUrl ?? "",
      projectRef: raw.projectRef ?? "",
      databaseHost: parsed.hostname,
      databasePort: Number(parsed.port || 6543),
      databaseName: decodeURIComponent(parsed.pathname.replace(/^\//, "")),
      databaseUser: decodeURIComponent(parsed.username),
      encryptedPassword: raw.encryptedPassword ?? ""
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
function databaseHelper(mode, args = [], payload, timeout = 6e4) {
  const service = app.isPackaged ? join(process.resourcesPath, "local-api") : join(__dirname, "../../../..", "services/local-api");
  const executable = app.isPackaged ? join(service, process.platform === "win32" ? "local-api.exe" : "local-api") : join(service, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
  const command = app.isPackaged ? [mode, ...args] : [join(service, "entrypoint.py"), mode, ...args];
  return new Promise((accept, reject) => {
    const child = spawn(executable, command, { cwd: service, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    let output = "";
    let overflow = false;
    const timer = setTimeout(() => child.kill(), timeout);
    child.stdin.on("error", () => void 0);
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      if (output.length + chunk.length > 1024 * 1024) {
        overflow = true;
        child.kill();
        return;
      }
      output += chunk;
    });
    child.once("error", () => {
      clearTimeout(timer);
      reject(new Error("The database service could not start."));
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      if (overflow || code !== 0) reject(new Error("The database operation did not complete. Try again."));
      else accept(output);
    });
    child.stdin.end(payload === void 0 ? void 0 : JSON.stringify(payload));
  });
}
function requireDesktopFrame(event) {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (window && event.senderFrame === event.sender.mainFrame && event.senderFrame?.url) {
    const source = new URL(event.senderFrame.url);
    if (source.protocol === "file:") {
      const path = fileURLToPath(source);
      if (path === join(__dirname, "../renderer/index.html") || path === loadedIndustryEntries.get(window)) return;
    } else if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL && source.origin === new URL(process.env.ELECTRON_RENDERER_URL).origin) {
      return;
    }
  }
  throw new Error("Untrusted application window.");
}
function databaseWorkspace(id) {
  const workspace = workspaces.active();
  if (!workspace || !industryPackageCatalog.some((item) => item.industryId === workspace.industryId && item.releaseStatus !== "COMING_SOON")) {
    throw new Error("Open an industry workspace before configuring its database.");
  }
  return workspace;
}
function cloudWorkspaceForConnection(id) {
  const configPath = selectedCloudPath(id);
  return workspaces.list().find((workspace) => join(workspaces.path(workspace), "cloud-database-config.json") === configPath);
}
async function cloudCredentials(input, id, reuseSaved = true) {
  const current = reuseSaved ? readStoredCloudConfig(selectedCloudPath(id)) : null;
  const databaseHost = input.databaseHost.trim();
  const databaseUser = input.databaseUser.trim();
  const databasePort = Number(input.databasePort);
  const databaseName = input.databaseName.trim();
  if (!databaseHost || !databaseUser || !databaseName || !Number.isInteger(databasePort) || databasePort < 1 || databasePort > 65535 || /[\s/,@?#]/.test(databaseHost)) {
    throw new Error("Enter a valid PostgreSQL host, port, database name and user.");
  }
  const projectRef = input.projectRef.trim();
  const projectUrl = input.projectUrl.trim();
  if (projectUrl) {
    const parsed = new URL(projectUrl);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.hostname.endsWith(".supabase.co") && parsed.hostname !== `${projectRef.toLowerCase()}.supabase.co`) {
      throw new Error("Enter the HTTPS project URL and its matching project reference.");
    }
  }
  const sameServer = current?.databaseHost === databaseHost && current.databaseUser === databaseUser && current.databasePort === databasePort;
  if (id && current && (!sameServer || current.databaseName !== databaseName)) throw new Error("Repair must retain the saved database identity.");
  const databasePassword = input.databasePassword || (sameServer ? await decryptCloudPassword(current) : "");
  if (!databasePassword) throw new Error("Enter the PostgreSQL password.");
  return { projectUrl, projectRef, databaseHost, databasePort, databaseName, databaseUser, databasePassword, encryptedPassword: "" };
}
async function assessCloud(input, id, operation = "test", explicitWorkspace) {
  const config = await cloudCredentials(input, id);
  const workspace = explicitWorkspace ?? (id ? cloudWorkspaceForConnection(id) : workspaces.active());
  if (!workspace && id && operation === "test") {
    const legacy = JSON.parse(await databaseHelper("--discover-cloud", [], config));
    return { ...legacy, state: !legacy.available ? "connection_failed" : legacy.compatible ? "ready_for_association" : "incompatible_database" };
  }
  if (!workspace) throw new Error("Choose an industry workspace first.");
  return JSON.parse(await databaseHelper("--cloud-database-admin", [], { config, industry: workspace.industryId, operation }));
}
function selectedCloudPath(id) {
  if (!id) return cloudConfigPath();
  const path = discoveredCloudPaths.get(id);
  if (!path) throw new Error("Refresh and select a saved cloud connection.");
  return path;
}
ipcMain.handle("cloud:get-config", async (event, id) => {
  requireDesktopFrame(event);
  const config = readStoredCloudConfig(selectedCloudPath(id));
  const workspace = id ? cloudWorkspaceForConnection(id) : workspaces.active();
  return {
    projectUrl: config?.projectUrl ?? "",
    projectRef: config?.projectRef ?? "",
    databaseHost: config?.databaseHost ?? "",
    databasePort: config?.databasePort ?? 5432,
    databaseName: config?.databaseName ?? "",
    databaseUser: config?.databaseUser ?? "",
    localDatabaseName: workspace ? workspaces.databaseName(workspace) : "",
    passwordConfigured: Boolean(await decryptCloudPassword(config))
  };
});
ipcMain.handle("cloud:test-config", async (event, input, id, industryId) => {
  requireDesktopFrame(event);
  if (industryId && !industryPackageCatalog.some((item) => item.industryId === industryId && item.releaseStatus !== "COMING_SOON")) {
    throw new Error("Choose an available industry.");
  }
  const workspace = industryId ? { industryId } : void 0;
  const verification = await assessCloud(input, id, "test", workspace);
  return { ...verification, ok: verification.available };
});
function protectCloudConfig(credentials) {
  if (!safeStorage.isEncryptionAvailable() || process.platform === "linux" && safeStorage.getSelectedStorageBackend() === "basic_text") {
    throw new Error("The operating-system credential store is unavailable on this device.");
  }
  const { databasePassword, ...config } = credentials;
  return { ...config, encryptedPassword: safeStorage.encryptString(databasePassword).toString("base64") };
}
async function writeCloudConfig(configPath, stored) {
  await mkdir(join(configPath, ".."), { recursive: true });
  const temporaryPath = `${configPath}.tmp`;
  await writeFile(temporaryPath, JSON.stringify(stored, null, 2), { encoding: "utf8", mode: 384 });
  await chmod(temporaryPath, 384);
  await rename(temporaryPath, configPath);
}
async function validateCloudAssociation(workspace, configPath, verification, credentials, repair = false) {
  if (!verification.compatible) throw new Error(verification.message ?? "Test and initialize a compatible database before saving.");
  if (repair) return;
  if (!workspace) throw new Error("Choose an industry workspace first.");
  if (verification.state === "ready_for_association") {
    const local = JSON.parse(await databaseHelper("--discover-workspace", [workspaces.path(workspace), workspaces.databaseName(workspace)]));
    if (!local.compatible || !local.organizationId || local.organizationId !== verification.organizationId || local.workspaceId !== verification.workspaceId || local.industryId !== workspace.industryId) {
      throw new Error("This initialized database belongs to another organization or needs verified association.");
    }
  }
  for (const other of workspaces.list()) {
    const path = join(workspaces.path(other), "cloud-database-config.json");
    if (path === configPath) continue;
    const saved = readStoredCloudConfig(path);
    if (saved?.databaseHost.toLowerCase() === credentials.databaseHost.toLowerCase() && saved.databasePort === credentials.databasePort && saved.databaseName === credentials.databaseName) {
      throw new Error("This cloud database is already configured for another workspace on this device.");
    }
  }
}
ipcMain.handle("cloud:save-config", async (event, input, id) => {
  requireDesktopFrame(event);
  if (savingCloudConfig || switchingWorkspace || shuttingDown || updaterInstalling) throw new Error("The workspace backend is busy. Try again shortly.");
  savingCloudConfig = true;
  try {
    const configPath = selectedCloudPath(id);
    const credentials = await cloudCredentials(input, id);
    const verification = await assessCloud(input, id);
    await validateCloudAssociation(id ? cloudWorkspaceForConnection(id) : workspaces.active(), configPath, verification, credentials, Boolean(id));
    const stored = protectCloudConfig(credentials);
    const previous = readStoredCloudConfig(configPath);
    await writeCloudConfig(configPath, stored);
    if (configPath === cloudConfigPath()) {
      try {
        await restartLocalApi();
      } catch (error) {
        if (previous) await writeCloudConfig(configPath, previous);
        else await unlink(configPath);
        await restartLocalApi();
        throw error;
      }
    }
    return { ok: true, passwordConfigured: true };
  } finally {
    savingCloudConfig = false;
  }
});
ipcMain.handle("cloud:prepare-database", async (event, input) => {
  requireDesktopFrame(event);
  if (savingCloudConfig || switchingWorkspace || shuttingDown || updaterInstalling) throw new Error("Another database operation is in progress.");
  savingCloudConfig = true;
  try {
    databaseWorkspace();
    return await assessCloud(input, void 0, "create");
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
    const suggestedName = basename(requestedPath || "Yenkasa-Invoice.pdf");
    return exportDocument(
      () => dialog.showSaveDialog(window, {
        title: "Save document as PDF",
        defaultPath: join(app.getPath("documents"), suggestedName.toLowerCase().endsWith(".pdf") ? suggestedName : `${suggestedName}.pdf`),
        filters: [{ name: "PDF document", extensions: ["pdf"] }]
      }),
      () => window.webContents.printToPDF({
        printBackground: true,
        pageSize: requestedPageSize?.startsWith("A5") ? "A5" : requestedPageSize?.startsWith("Letter") ? "Letter" : requestedPageSize?.startsWith("80 mm") ? { width: 8e4, height: 2e5 } : requestedPageSize?.startsWith("58 mm") ? { width: 58e3, height: 2e5 } : "A4",
        margins: { marginType: "none" }
      }),
      (path, pdf) => writeFile(path, pdf)
    );
  }
);
ipcMain.handle("desktop:export-spreadsheet", async (event, content, suggestedName) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) return null;
  if (typeof content !== "string" || content.length > 2e7 || !content.startsWith('<?xml version="1.0"')) {
    throw new Error("Invalid spreadsheet data");
  }
  const name = basename(suggestedName || "Yenkasa-school-report.xml");
  return exportDocument(
    () => dialog.showSaveDialog(window, {
      title: "Save report for Excel",
      defaultPath: join(app.getPath("documents"), name.toLowerCase().endsWith(".xml") ? name : `${name}.xml`),
      filters: [{ name: "Excel XML spreadsheet", extensions: ["xml"] }]
    }),
    () => content,
    (path, data) => writeFile(path, data, "utf8")
  );
});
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
  return industryPackages.discoverPackages();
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
ipcMain.handle("industry:launch-installed", async (event, industryId, beverageLogin) => {
  requireDesktopFrame(event);
  if (beverageLogin !== void 0 && (industryId !== independentIndustry || beverageLogin !== "staff")) {
    throw new Error("Invalid industry login selection.");
  }
  if (workspaces.active()?.industryId !== industryId) throw new Error("Open this industry workspace before launching its application.");
  const entry = await resolveIndustryEntry(industryId);
  if (!entry) throw new Error(`No installed package is registered for ${industryId}.`);
  await writeFile(activeIndustryPath(), JSON.stringify({ industryId, version: entry.version }, null, 2), { mode: 384 });
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) throw new Error("The application window is unavailable.");
  loadedIndustryEntries.set(window, entry.entryPoint);
  const query = {};
  if (entry.bundled) query.bundledSchool = "1";
  if (beverageLogin === "staff") query.beverageLogin = "staff";
  await window.loadFile(entry.entryPoint, { query });
  return true;
});
ipcMain.handle("workspace:current", () => {
  const active = workspaces.active();
  return active ? { ...active, localDatabaseName: workspaces.databaseName(active), databaseConfigured: existsSync(workspaces.databasePath(active)) } : null;
});
ipcMain.handle("workspace:list", () => workspaces.list());
const discoveredCloudPaths = /* @__PURE__ */ new Map();
const discoveredLocalWorkspaces = /* @__PURE__ */ new Map();
ipcMain.handle("database:discover", async (event) => {
  requireDesktopFrame(event);
  const service = app.isPackaged ? join(process.resourcesPath, "local-api") : join(__dirname, "../../../..", "services/local-api");
  const executable = app.isPackaged ? join(service, process.platform === "win32" ? "local-api.exe" : "local-api") : join(service, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
  discoveredCloudPaths.clear();
  const workspaceRecords = workspaces.list();
  const locations = /* @__PURE__ */ new Set([...workspaceRecords.map((workspace) => workspaces.path(workspace)), join(suiteDataPath, ".")]);
  for (const parentName of ["workspaces", "organizations"]) {
    const parent = join(suiteDataPath, parentName);
    if (!existsSync(parent)) continue;
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      if (entry.isDirectory()) locations.add(join(parent, entry.name));
    }
  }
  const localRows = [];
  const cloudRows = [];
  for (const location of locations) {
    const workspace = workspaceRecords.find((item) => resolve(workspaces.path(item)) === resolve(location));
    const name = workspace ? workspaces.databaseName(workspace) : legacyDatabaseName;
    const databasePath = workspace ? workspaces.databasePath(workspace) : join(location, "data", name);
    let local = { available: false, compatible: false, reason: "database_missing" };
    if (existsSync(databasePath)) {
      try {
        local = JSON.parse(execFileSync(
          executable,
          app.isPackaged ? ["--discover-workspace", location, name] : [join(service, "entrypoint.py"), "--discover-workspace", location, name],
          { encoding: "utf8", timeout: 15e3 }
        ));
      } catch {
        local = { available: true, compatible: false, reason: "database_inspection_failed" };
      }
    }
    if (local.available || workspace) {
      localRows.push({
        key: `local:${workspace?.id ?? resolve(location)}`,
        location,
        metadata: { ...local, databaseName: name },
        workspace
      });
    }
    const configPath = join(location, "cloud-database-config.json");
    if (!existsSync(configPath)) continue;
    try {
      const stored = JSON.parse(readFileSync(configPath, "utf8"));
      let cloudConfig;
      if (stored.databaseHost && stored.databaseName && stored.databaseUser) {
        cloudConfig = {
          projectUrl: stored.projectUrl ?? "",
          projectRef: stored.projectRef ?? "",
          databaseHost: stored.databaseHost,
          databasePort: Number(stored.databasePort ?? 5432),
          databaseName: stored.databaseName,
          databaseUser: stored.databaseUser,
          encryptedPassword: stored.encryptedPassword ?? ""
        };
      } else if (stored.databaseUrl) {
        const parsed = new URL(stored.databaseUrl.replace("postgresql+psycopg://", "postgresql://"));
        cloudConfig = {
          projectUrl: stored.projectUrl ?? "",
          projectRef: stored.projectRef ?? "",
          databaseHost: parsed.hostname,
          databasePort: Number(parsed.port || 6543),
          databaseName: decodeURIComponent(parsed.pathname.replace(/^\//, "")),
          databaseUser: decodeURIComponent(parsed.username),
          encryptedPassword: stored.encryptedPassword ?? ""
        };
      } else continue;
      const password = await decryptCloudPassword(cloudConfig);
      if (!password) {
        cloudRows.push({ key: `cloud:${location}`, location, workspace, configuredIndustry: workspace?.industryId ?? null, metadata: { available: false, compatible: false, databaseName: cloudConfig.databaseName, reason: "credentials_unavailable" } });
        continue;
      }
      const payload = JSON.stringify({ ...cloudConfig, databasePassword: password });
      const cloud = JSON.parse(execFileSync(
        executable,
        app.isPackaged ? ["--discover-cloud"] : [join(service, "entrypoint.py"), "--discover-cloud"],
        { encoding: "utf8", timeout: 12e3, input: payload }
      ));
      cloudRows.push({ key: `cloud:${location}`, location, workspace, configuredIndustry: workspace?.industryId ?? cloud.industryId ?? null, metadata: cloud });
    } catch {
      const stored = (() => {
        try {
          return JSON.parse(readFileSync(configPath, "utf8"));
        } catch {
          return {};
        }
      })();
      cloudRows.push({ key: `cloud:${location}`, location, workspace, configuredIndustry: workspace?.industryId ?? null, metadata: { available: false, compatible: false, databaseName: stored.databaseName, reason: "cloud_unavailable" } });
    }
  }
  const results = [];
  discoveredLocalWorkspaces.clear();
  const identityCounts = /* @__PURE__ */ new Map();
  for (const local of localRows) {
    if (local.metadata.workspaceId) identityCounts.set(local.metadata.workspaceId, (identityCounts.get(local.metadata.workspaceId) ?? 0) + 1);
  }
  const sameIdentity = (local, cloud) => Boolean(
    local.organizationId && local.workspaceId && local.industryId && local.organizationId === cloud.organizationId && local.workspaceId === cloud.workspaceId && local.industryId === cloud.industryId
  );
  const usedCloud = /* @__PURE__ */ new Set();
  for (const local of localRows) {
    const matching = cloudRows.find((cloud) => !usedCloud.has(cloud.key) && local.metadata.compatible && cloud.metadata.compatible && sameIdentity(local.metadata, cloud.metadata));
    if (matching) usedCloud.add(matching.key);
    const associatedCloud = cloudRows.find((cloud) => cloud.location === local.location && cloud.metadata.available && cloud.metadata.compatible);
    const duplicateIdentity = Boolean(local.metadata.workspaceId && (identityCounts.get(local.metadata.workspaceId) ?? 0) > 1);
    const mismatch = duplicateIdentity || Boolean(associatedCloud && !sameIdentity(local.metadata, associatedCloud.metadata));
    const pending = Boolean(local.workspace && local.metadata.reason === "organization_pending");
    const legacy = Boolean(local.metadata.reason === "legacy_migration_required" && local.metadata.organizationId && local.metadata.industryId && (!local.workspace || local.workspace.industryId === local.metadata.industryId));
    const selectableIndustry = local.metadata.industryId ?? local.workspace?.industryId;
    const canSelect = Boolean(!mismatch && selectableIndustry && (pending || legacy || local.metadata.compatible && local.metadata.organizationId && local.metadata.workspaceId));
    if (canSelect) discoveredLocalWorkspaces.set(local.key, {
      directory: local.location,
      industryId: selectableIndustry,
      workspaceId: local.metadata.workspaceId ?? null,
      organizationId: local.metadata.organizationId ?? null,
      registryId: local.workspace?.id
    });
    results.push({
      id: local.key,
      organizationName: local.metadata.organizationName ?? matching?.metadata.organizationName ?? null,
      organizationId: local.metadata.organizationId ?? matching?.metadata.organizationId ?? null,
      workspaceId: local.metadata.workspaceId ?? matching?.metadata.workspaceId ?? null,
      industryId: local.metadata.industryId ?? matching?.metadata.industryId ?? local.workspace?.industryId ?? null,
      databaseName: local.metadata.databaseName ?? null,
      localDatabaseName: local.metadata.databaseName ?? null,
      cloudDatabaseName: matching?.metadata.databaseName ?? cloudRows.find((row) => row.location === local.location)?.metadata.databaseName ?? null,
      registeredWorkspaceId: local.workspace?.id ?? null,
      createdAt: local.metadata.createdAt ?? matching?.metadata.createdAt ?? null,
      localAvailable: local.metadata.available,
      cloudAvailable: Boolean(matching?.metadata.available && matching.metadata.compatible),
      compatibility: local.metadata.compatible ? "compatible" : "incompatible",
      status: mismatch ? "identity_mismatch" : pending ? "setup_pending" : legacy ? "legacy_migration_required" : !local.metadata.compatible ? "incompatible" : matching?.metadata.compatible ? "local_and_cloud" : associatedCloud ? "cloud_unavailable" : "local_only",
      schemaVersion: local.metadata.schemaVersion ?? null,
      recordCounts: local.metadata.recordCounts ?? {},
      selectable: canSelect,
      industryIdForSelection: canSelect ? selectableIndustry : null,
      details: duplicateIdentity ? "Duplicate workspace identity found on this device; manual review is required." : local.metadata.reason ?? (matching?.metadata.compatible ? null : matching?.metadata.reason ?? null)
    });
  }
  for (const cloud of cloudRows) {
    if (usedCloud.has(cloud.key)) continue;
    const repairId = `cloud:${cloud.location}`;
    discoveredCloudPaths.set(repairId, join(cloud.location, "cloud-database-config.json"));
    const matchingLocal = localRows.find((local) => sameIdentity(local.metadata, cloud.metadata));
    const identityMismatch = Boolean(matchingLocal) || Boolean(cloud.metadata.available && cloud.metadata.compatible && localRows.some((local) => local.location === cloud.location && local.metadata.compatible && !sameIdentity(local.metadata, cloud.metadata)));
    results.push({
      id: repairId,
      organizationName: cloud.metadata.organizationName ?? null,
      organizationId: cloud.metadata.organizationId ?? null,
      workspaceId: cloud.metadata.workspaceId ?? null,
      industryId: cloud.metadata.industryId ?? cloud.workspace?.industryId ?? cloud.configuredIndustry,
      databaseName: cloud.metadata.databaseName ?? null,
      createdAt: cloud.metadata.createdAt ?? null,
      localAvailable: false,
      cloudAvailable: Boolean(cloud.metadata.available && cloud.metadata.compatible),
      compatibility: cloud.metadata.compatible ? "compatible" : "unknown",
      status: identityMismatch ? "identity_mismatch" : cloud.metadata.compatible ? "cloud_only" : ["cloud_unavailable", "credentials_unavailable"].includes(cloud.metadata.reason ?? "") ? "cloud_unavailable" : "incompatible",
      schemaVersion: null,
      recordCounts: {},
      selectable: false,
      industryIdForSelection: null,
      details: cloud.metadata.reason ?? (cloud.metadata.compatible ? "Cloud record discovery is available, but local data restoration is not implemented for this database." : null)
    });
  }
  return results;
});
ipcMain.handle("database:use", async (event, id) => {
  requireDesktopFrame(event);
  const discovered = discoveredLocalWorkspaces.get(id);
  if (!discovered) throw new Error("Refresh the workspace list and select a compatible local database.");
  const directory = resolve(discovered.directory);
  const registered = discovered.registryId ? workspaces.get(discovered.registryId) : workspaces.list().find((item) => resolve(workspaces.path(item)) === directory);
  const current = JSON.parse(await databaseHelper("--discover-workspace", [
    directory,
    registered ? workspaces.databaseName(registered) : legacyDatabaseName
  ]));
  const knownLegacy = current.reason === "legacy_migration_required" && current.industryId === discovered.industryId && current.organizationId === discovered.organizationId && Boolean(current.organizationId) && discovered.workspaceId === null && (!registered || registered.industryId === discovered.industryId);
  if (!knownLegacy && !(registered && current.reason === "organization_pending" && discovered.workspaceId === null) && (!current.compatible || current.industryId !== discovered.industryId || current.workspaceId !== discovered.workspaceId || current.organizationId !== discovered.organizationId)) {
    throw new Error("The database identity changed after discovery. Refresh before opening.");
  }
  if (registered) {
    if (knownLegacy) {
      const snapshot = JSON.parse(await databaseHelper("--inspect-workspace", [directory, workspaces.databaseName(registered)]));
      if (!snapshot.backupPath || !existsSync(snapshot.backupPath) || snapshot.organizationId !== discovered.organizationId || snapshot.industryId !== discovered.industryId || (snapshot.workspaceId ?? null) !== discovered.workspaceId) {
        throw new Error("The legacy database could not be backed up safely.");
      }
    }
    return switchOrganizationWorkspace(discovered.industryId, registered.id);
  }
  const backup = JSON.parse(await databaseHelper("--inspect-workspace", [directory]));
  if (!backup.backupPath || !existsSync(backup.backupPath) || (backup.workspaceId ?? null) !== discovered.workspaceId || backup.industryId !== discovered.industryId || backup.organizationId !== discovered.organizationId) {
    throw new Error("The existing database could not be safely registered.");
  }
  const workspace = workspaces.adopt(discovered.industryId, relative(suiteDataPath, directory), backup.backupPath, backup.workspaceId || void 0);
  return switchOrganizationWorkspace(discovered.industryId, workspace.id);
});
ipcMain.handle("workspace:open", async (event, industryId, workspaceId) => {
  requireDesktopFrame(event);
  return switchOrganizationWorkspace(industryId, workspaceId);
});
ipcMain.handle("database:create-workspace", async (event, input) => {
  requireDesktopFrame(event);
  const { industryId } = input;
  if (!industryPackageCatalog.some((item) => item.industryId === industryId && item.releaseStatus !== "COMING_SOON")) throw new Error("Choose an available industry.");
  if (savingCloudConfig || switchingWorkspace || shuttingDown || updaterInstalling) throw new Error("Another workspace operation is in progress.");
  savingCloudConfig = true;
  let workspace;
  try {
    workspace = workspaces.allocate(industryId, input.localDatabaseName);
    const data = join(workspaces.path(workspace), "data");
    const configPath = join(workspaces.path(workspace), "cloud-database-config.json");
    let protectedConfig;
    if (input.cloud) {
      const credentials = await cloudCredentials(input.cloud, void 0, false);
      protectedConfig = protectCloudConfig(credentials);
      const assessed = JSON.parse(await databaseHelper(
        "--cloud-database-admin",
        [],
        { config: credentials, industry: industryId, operation: "create" }
      ));
      if (assessed.state !== "database_initialized") {
        throw new Error(assessed.message ?? "Use an empty cloud database for a new organization. Existing organizations must be opened from Available Databases.");
      }
      await validateCloudAssociation(workspace, configPath, assessed, credentials);
    }
    const result = JSON.parse(await databaseHelper("--local-database-admin", [], {
      operation: "create",
      directory: data,
      name: workspace.localDatabaseName,
      industry: industryId,
      workspace: workspace.id
    }));
    if (!result.ok) throw new Error(result.message);
    if (protectedConfig) await writeCloudConfig(configPath, protectedConfig);
    workspaces.register(workspace);
  } finally {
    savingCloudConfig = false;
  }
  try {
    await switchOrganizationWorkspace(industryId, workspace.id);
  } catch {
    return { id: workspace.id, opened: false };
  }
  return { id: workspace.id, opened: true };
});
ipcMain.handle("database:rename-local", async (event, input) => {
  requireDesktopFrame(event);
  if (savingCloudConfig || switchingWorkspace || shuttingDown || updaterInstalling) throw new Error("Another workspace operation is in progress.");
  const workspace = workspaces.get(input.workspaceId);
  if (!workspace) throw new Error("Choose a registered workspace.");
  const name = validateLocalDatabaseName(input.localDatabaseName);
  const isActive = workspaces.active()?.id === workspace.id;
  savingCloudConfig = true;
  let stopped = false;
  let renamed = false;
  try {
    if (isActive) {
      await stopWorkspaceBackend();
      stopped = true;
    }
    const output = JSON.parse(await databaseHelper("--local-database-admin", [], {
      operation: "rename",
      directory: join(workspaces.path(workspace), "data"),
      old_name: workspaces.databaseName(workspace),
      new_name: name,
      username: input.username,
      password: input.password
    }, 18e4));
    if (!output.ok) throw new Error(output.message);
    workspaces.setDatabaseName(workspace.id, name, output.backupPath);
    renamed = true;
    if (isActive) await restartLocalApi();
    return { ok: true, localDatabaseName: name };
  } catch (error) {
    if (stopped) await stopWorkspaceBackend();
    if (renamed) workspaces.setDatabaseName(workspace.id, workspace.localDatabaseName, workspace.backupPath);
    if (stopped) await restartLocalApi();
    throw error;
  } finally {
    savingCloudConfig = false;
  }
});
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
async function licensingStorageKey() {
  if (!safeStorage.isEncryptionAvailable() || process.platform === "linux" && safeStorage.getSelectedStorageBackend() === "basic_text") return "";
  const path = join(suiteDataPath, "beverage-licensing-key");
  try {
    return safeStorage.decryptString(await readFile(path));
  } catch (error) {
    if (error.code !== "ENOENT") return "";
  }
  const key2 = randomBytes(32).toString("base64");
  try {
    await writeFile(path, safeStorage.encryptString(key2), { mode: 384, flag: "wx" });
    return key2;
  } catch {
    return "";
  }
}
async function startLocalApi(reusePort = false, authorityCredential) {
  if (workspaces.active()?.industryId === independentIndustry && !authorityCredential) {
    throw new Error("Independent industry runtime is not enabled.");
  }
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
  const workspace = workspaces.active();
  if (workspace && !existsSync(workspaces.databasePath(workspace))) {
    throw new Error("The saved local database is missing. Choose another workspace or restore a backup.");
  }
  const licenseKey = authorityCredential ? await licensingStorageKey() : "";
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
      YENKASA_LOCAL_DATABASE_NAME: workspace ? workspaces.databaseName(workspace) : "",
      YENKASA_WORKSPACE_ID: workspaces.active()?.id ?? "",
      YENKASA_WORKSPACE_INDUSTRY: workspaces.active()?.industryId ?? "",
      APP_ENV: isPackaged ? "production" : process.env.APP_ENV ?? "development",
      DEVICE_ACTIVATION_REQUIRED: isPackaged ? "true" : process.env.DEVICE_ACTIVATION_REQUIRED ?? "true",
      LOCAL_API_HOST: "127.0.0.1",
      LOCAL_API_PORT: String(localApiPort),
      YENKASA_BACKEND_PARENT_PIPE: isPackaged ? "1" : "",
      ...cloudEnvironment(),
      ...telemetryEnvironment(),
      YENKASA_BEVERAGE_LICENSE_BINDING: !isPackaged && workspaces.active()?.industryId === independentIndustry ? process.env.YENKASA_BEVERAGE_LICENSE_BINDING ?? "" : "",
      YENKASA_IDENTITY_AUTHORITY_TOKEN: authorityCredential ?? "",
      YENKASA_BEVERAGE_STORAGE_KEY: licenseKey,
      YENKASA_APP_VERSION: app.getVersion(),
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
    const config = readStoredCloudConfig();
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
function createIndependentRuntime() {
  return new PairedIndustryRuntime(
    (environment) => new SuiteAuthorityRuntime({
      async launch(workspace, trustedEnvironment) {
        const active = workspaces.active();
        if (!active || active.id !== workspace.id || active.industryId !== workspace.industryId || join(workspaces.path(active), "data") !== workspace.dataDirectory) {
          throw new Error("Authority workspace mismatch");
        }
        await startLocalApi(false, trustedEnvironment.YENKASA_IDENTITY_AUTHORITY_TOKEN);
        return localApiPort;
      },
      stop: stopLocalApi
    }, environment),
    (environment) => new ExecutableIndustryRuntime(async () => {
      if (!industryPackages) throw new Error("Industry package manager unavailable");
      if (!app.isPackaged && process.env.YENKASA_BEVERAGE_BACKEND_DIR) {
        const developmentEntry = join(resolve(process.env.YENKASA_BEVERAGE_BACKEND_DIR), "host_entry.py");
        const developmentPython = join(resolve(__dirname, "../../../../services/local-api"), ".venv", "bin", "python");
        if (!existsSync(developmentEntry) || !existsSync(developmentPython)) throw new Error("Beverage development backend or Python runtime is unavailable.");
        return developmentPython;
      }
      const executable = await industryPackages.resolveInstalledBackend(independentIndustry);
      if (!executable) throw new Error("Verified independent backend unavailable");
      return executable;
    }, 12e4, {
      YENKASA_IDENTITY_AUTHORITY_TOKEN: environment.YENKASA_IDENTITY_AUTHORITY_TOKEN,
      YENKASA_IDENTITY_AUTHORITY_PORT: environment.YENKASA_IDENTITY_AUTHORITY_PORT
    }, !app.isPackaged && process.env.YENKASA_BEVERAGE_BACKEND_DIR ? [join(resolve(process.env.YENKASA_BEVERAGE_BACKEND_DIR), "host_entry.py")] : [])
  );
}
let pairedRuntime;
ipcMain.handle("beverage:setup", async (event, operation, payload, ownerSession) => {
  if (event.senderFrame !== event.sender.mainFrame || !BrowserWindow.fromWebContents(event.sender)) throw new Error("Untrusted frame");
  if (workspaces.active()?.industryId !== independentIndustry || !pairedRuntime?.ready) throw new Error("Beverage workspace unavailable");
  if (typeof ownerSession !== "string" || ownerSession.length > 128 || !payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid setup request");
  return pairedRuntime.setup(operation, payload, ownerSession);
});
ipcMain.handle("beverage:subscription", async (event, operation, payload, session2) => {
  if (event.senderFrame !== event.sender.mainFrame || !BrowserWindow.fromWebContents(event.sender)) throw new Error("Untrusted frame");
  if (workspaces.active()?.industryId !== independentIndustry || !pairedRuntime?.ready) throw new Error("Beverage workspace unavailable");
  if (typeof session2 !== "string" || !session2.length || session2.length > 128 || !payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid subscription request");
  if (Buffer.byteLength(JSON.stringify(payload), "utf8") > 8 * 1024 * 1024) throw new Error("Subscription payload too large");
  return pairedRuntime.subscription(operation, payload, session2);
});
ipcMain.handle("beverage:catalog", async (event, operation, branchId, payload, session2) => {
  if (event.senderFrame !== event.sender.mainFrame || !BrowserWindow.fromWebContents(event.sender)) throw new Error("Untrusted frame");
  if (workspaces.active()?.industryId !== independentIndustry || !pairedRuntime?.ready) throw new Error("Beverage workspace unavailable");
  if (typeof branchId !== "string" || !branchId || branchId.length > 36 || typeof session2 !== "string" || !session2 || session2.length > 128 || !payload || typeof payload !== "object" || Array.isArray(payload) || Buffer.byteLength(JSON.stringify(payload), "utf8") > 16384) throw new Error("Invalid catalog request");
  return pairedRuntime.catalog(operation, branchId, payload, session2);
});
ipcMain.handle("beverage:auth", async (event, operation, payload) => {
  if (event.senderFrame !== event.sender.mainFrame || !BrowserWindow.fromWebContents(event.sender)) throw new Error("Untrusted frame");
  if (workspaces.active()?.industryId !== independentIndustry || !pairedRuntime?.ready) throw new Error("Beverage workspace unavailable");
  if (!["login", "owner-login", "logout", "introspect", "activation-status", "activate-device"].includes(operation) || !payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid authentication request");
  if (Buffer.byteLength(JSON.stringify(payload), "utf8") > 16384) throw new Error("Authentication payload too large");
  return pairedRuntime.auth(operation, payload);
});
async function startWorkspaceBackend() {
  const workspace = workspaces.active();
  if (workspace?.industryId === independentIndustry) {
    if (pairedRuntime) throw new Error("Independent runtime already owned.");
    const runtime = createIndependentRuntime();
    pairedRuntime = runtime;
    try {
      await runtime.start({
        id: workspace.id,
        industryId: workspace.industryId,
        dataDirectory: join(workspaces.path(workspace), "data")
      });
    } catch (error) {
      try {
        await stopWorkspaceBackend();
      } catch (cleanup) {
        throw new AggregateError([error, cleanup], "Independent runtime startup and cleanup failed.");
      }
      throw error;
    }
    return;
  }
  await startLocalApi();
  await waitForLocalApiReady();
}
async function stopWorkspaceBackend() {
  if (pairedRuntime) {
    await pairedRuntime.stop();
    pairedRuntime = void 0;
  } else await stopLocalApi();
}
async function restartLocalApi() {
  if (workspaces.active()?.industryId === independentIndustry) {
    await stopWorkspaceBackend();
    await startWorkspaceBackend();
    return;
  }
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
function productIconPath() {
  const filename = process.platform === "win32" ? "yenkasa-africa-emblem.ico" : "yenkasa-africa-emblem.png";
  return join(
    app.isPackaged ? process.resourcesPath : app.getAppPath(),
    app.isPackaged ? `branding/${filename}` : `src/assets/branding/${filename}`
  );
}
async function createWindow(configureIndustry) {
  const iconPath = productIconPath();
  const window = new BrowserWindow({
    width: 1586,
    height: 992,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: "#f8fafc",
    icon: iconPath,
    webPreferences: {
      session: session.fromPath(workspaces.active() ? workspaces.path(workspaces.active()) : join(suiteDataPath, "launcher")),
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
  if (process.env.ELECTRON_RENDERER_URL && !app.isPackaged) {
    const url = new URL(process.env.ELECTRON_RENDERER_URL);
    if (configureIndustry) url.searchParams.set("configureIndustry", configureIndustry);
    await window.loadURL(url.href);
  } else {
    await window.loadFile(join(__dirname, "../renderer/index.html"), { query: configureIndustry ? { configureIndustry } : void 0 });
  }
  return window;
}
function activeIndustryPath() {
  const workspace = workspaces.active();
  return join(workspace ? workspaces.path(workspace) : join(suiteDataPath, "launcher"), "active-industry.json");
}
async function resolveIndustryEntry(industryId) {
  const entryPoint = industryId === independentIndustry ? beverageDevelopmentEntry() : void 0;
  if (entryPoint) {
    if (existsSync(entryPoint)) {
      console.info("[beverage-dev] Loading the Beverage development frontend:", entryPoint);
      return { version: "development-source", entryPoint, bundled: false };
    }
    throw new Error("The Beverage development frontend build is missing. Run npm run dev:desktop from the Suite workspace.");
  }
  const installed = (await industryPackages?.installedPackages())?.find((item) => item.industryId === industryId);
  if (!usesBundledSchool(industryId)) return installed ? { ...installed, bundled: false } : null;
  const core = version$1(app.getVersion());
  const installedVersion = installed && version$1(installed.version);
  if (installed && installedVersion && compare(installedVersion, core) > 0) return { ...installed, bundled: false };
  return { version: app.getVersion(), entryPoint: join(__dirname, "../renderer/index.html"), bundled: true };
}
const cleanProfileArgument = process.argv.find(
  (argument) => argument.startsWith("--clean-install-test-dir=")
);
const cleanProfilePath = process.env.YENKASA_CLEAN_INSTALL_DIR || cleanProfileArgument?.slice("--clean-install-test-dir=".length);
if (cleanProfilePath) {
  const resolvedCleanProfilePath = resolve(cleanProfilePath);
  mkdirSync(resolvedCleanProfilePath, { recursive: true });
  app.setPath("userData", resolvedCleanProfilePath);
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
  if (!existsSync(join(path, "data", legacyDatabaseName)) || workspaces.list().some((item) => workspaces.path(item) === path)) continue;
  const service = app.isPackaged ? join(process.resourcesPath, "local-api") : join(__dirname, "../../../..", "services/local-api");
  const executable = app.isPackaged ? join(service, process.platform === "win32" ? "local-api.exe" : "local-api") : join(service, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
  const args = app.isPackaged ? ["--inspect-workspace", path] : [join(service, "entrypoint.py"), "--inspect-workspace", path];
  const inspected = JSON.parse(execFileSync(executable, args, { encoding: "utf8", timeout: 3e4 }));
  if (inspected.industryId && inspected.backupPath) {
    workspaces.adopt(inspected.industryId, directory, inspected.backupPath, inspected.workspaceId || void 0);
  }
}
const activeWorkspace = workspaces.active();
const runtimePath = activeWorkspace ? workspaces.path(activeWorkspace) : join(suiteDataPath, "launcher");
mkdirSync(runtimePath, { recursive: true });
let switchingWorkspace = false;
async function switchOrganizationWorkspace(industryId, workspaceId) {
  if (!industryPackageCatalog.some((item) => item.industryId === industryId && item.releaseStatus !== "COMING_SOON")) throw new Error("This industry is not available.");
  if (switchingWorkspace || savingCloudConfig || shuttingDown || updaterInstalling) throw new Error("The workspace backend is busy. Try again shortly.");
  const workspace = workspaceId ? workspaces.get(workspaceId) : workspaces.forIndustry(industryId);
  if (!workspace || workspace.industryId !== industryId) throw new Error("Select or create an organization from Available Databases.");
  if (!existsSync(workspaces.databasePath(workspace))) throw new Error("The saved local database is missing. Restore it before continuing.");
  if (workspaces.active()?.id === workspace.id && industryId !== independentIndustry) {
    await waitForLocalApiReady();
    return false;
  }
  switchingWorkspace = true;
  const previous = workspaces.active();
  let transitionStarted = false;
  try {
    const entry = app.isPackaged || industryId === independentIndustry ? await resolveIndustryEntry(industryId) : null;
    if ((app.isPackaged || industryId === independentIndustry) && !entry) {
      throw new Error("Install the industry package from the launcher first.");
    }
    if (industryId === independentIndustry && (app.isPackaged || !process.env.YENKASA_BEVERAGE_BACKEND_DIR) && !await industryPackages?.resolveInstalledBackend(independentIndustry)) throw new Error("Install a verified Beverage backend first.");
    transitionStarted = true;
    await stopWorkspaceBackend();
    workspaces.activate(workspace);
    await startWorkspaceBackend();
    if (industryId !== independentIndustry) {
      const selectionResponse = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`);
      if (!selectionResponse.ok) throw new Error("The selected workspace could not be read.");
      const selection = await selectionResponse.json();
      if (selection.industryProfile && selection.industryProfile !== industryId) throw new Error(`Workspace database belongs to ${selection.industryProfile}, not ${industryId}.`);
      if (!selection.industryProfile) {
        const response = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`, { method: "PUT", headers: { "Content-Type": "application/json", "X-Role": "HQ_ADMIN" }, body: JSON.stringify({ industryProfile: industryId }) });
        if (!response.ok) throw new Error("Unable to initialize the selected workspace.");
      }
    }
    process.env.LOCAL_API_PORT = String(localApiPort);
    const window = BrowserWindow.getAllWindows()[0];
    await createWindow(industryId);
    window?.destroy();
    return true;
  } catch (error) {
    if (transitionStarted) {
      try {
        await stopWorkspaceBackend();
        workspaces.setActive(previous);
        await startWorkspaceBackend();
        process.env.LOCAL_API_PORT = String(localApiPort);
      } catch (recoveryError) {
        throw new AggregateError([error, recoveryError], "Workspace switch failed and previous backend could not be recovered.");
      }
    }
    throw error;
  } finally {
    switchingWorkspace = false;
  }
}
app.whenReady().then(async () => {
  if (process.platform === "darwin") app.dock?.setIcon(productIconPath());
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
      if (switchingWorkspace || savingCloudConfig || shuttingDown || updaterInstalling) throw new Error("Wait for the workspace backend to finish.");
      updaterInstalling = true;
      await stopWorkspaceBackend();
      backendStoppedForQuit = true;
    },
    ownsBackend: () => updaterInstalling,
    recover: async () => {
      if (!updaterInstalling) return;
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
  let workspaceStartupFailed = false;
  try {
    await startWorkspaceBackend();
  } catch (error) {
    if (!activeWorkspace) throw error;
    workspaceStartupFailed = true;
    await stopWorkspaceBackend();
    workspaces.setActive(null);
    await startWorkspaceBackend();
    console.error("[workspace] workspace startup failed", error instanceof Error ? error.message : "");
  }
  if (!workspaceStartupFailed && activeWorkspace && activeWorkspace.industryId !== independentIndustry) {
    const selection = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`).then((response) => response.json());
    if (selection.industryProfile && selection.industryProfile !== activeWorkspace.industryId) throw new Error("Workspace database industry does not match its registry.");
    if (!selection.industryProfile) {
      const response = await fetch(`http://127.0.0.1:${localApiPort}/api/industry/selection`, { method: "PUT", headers: { "Content-Type": "application/json", "X-Role": "HQ_ADMIN" }, body: JSON.stringify({ industryProfile: activeWorkspace.industryId }) });
      if (!response.ok) throw new Error("Unable to initialize the selected workspace.");
    }
  }
  process.env.LOCAL_API_PORT = String(localApiPort);
  await createWindow();
  if (workspaceStartupFailed) {
    dialog.showErrorBox("Saved workspace unavailable", "Check the saved database and industry package in Available Databases before opening the workspace.");
  }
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
  void stopWorkspaceBackend().then(() => {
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
