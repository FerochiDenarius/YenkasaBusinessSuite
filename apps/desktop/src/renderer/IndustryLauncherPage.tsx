import { useEffect, useMemo, useState } from 'react';
import { Blocks, Check, ChevronRight, Cloud, Factory, GraduationCap, Layers3, LoaderCircle, Sprout, Wine } from 'lucide-react';
import type { IndustryId, IndustryPackageManifest, IndustryReleaseManifest } from '@yenkasa/industry-registry';
import { industryPackageCatalog, resolveIndustryPackage } from '@yenkasa/industry-registry';
import type { IndustryProfile } from './api';
import { IndustryDownloadProgressPage, type IndustryDownloadSnapshot } from './IndustryDownloadProgressPage';
import { IndustryInstallProgressPage, type IndustryInstallSnapshot } from './IndustryInstallProgressPage';
import type { PackageTransferSnapshot } from '../main/industry-package-manager';
import type { IndustryDiscoveryStatus } from '../main/industry-package-manager';
import { ProductLogo } from './ProductLogo';

export type LauncherIndustry = IndustryProfile | 'BEVERAGE_WATER_MANUFACTURING';
type IndustryOption = { id: LauncherIndustry; name: string; description: string; icon: typeof Factory };
const options: IndustryOption[] = [
  { id: 'SCHOOL_MANAGEMENT', name: 'School Management', description: 'Manage students, teachers, fees, attendance, examinations and more.', icon: GraduationCap },
  { id: 'BLOCK_FACTORY_MANUFACTURING', name: 'Block Factory Manufacturing', description: 'Manage block production, raw materials, stock, sales and accounts.', icon: Factory },
  { id: 'BUILDERS_STOCK_MANAGEMENT', name: 'Builders Stock Management', description: 'Manage building materials, purchasing, inventory, sales, cashier payments and material releases.', icon: Blocks },
  { id: 'BEVERAGE_WATER_MANUFACTURING', name: 'Drinks Manufacturing', description: 'Manage beverage production, packaging and distribution.', icon: Wine },
];
const comingSoon = [
  { name: 'Farm Management', description: 'Manage farm operations, crop production and sales.', icon: Sprout },
];

export function IndustryLauncherPage({
  selectedIndustry,
  online,
  onContinue,
  onHelp,
}: {
  selectedIndustry: LauncherIndustry | '';
  online: boolean;
  onContinue: (industry: LauncherIndustry) => Promise<void>;
  onHelp: () => void;
}) {
  const [selected, setSelected] = useState<LauncherIndustry | ''>(selectedIndustry);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState<'welcome' | 'download' | 'install'>('welcome');
  const [releases, setReleases] = useState<IndustryReleaseManifest[]>([]);
  const [discoveryStatuses, setDiscoveryStatuses] = useState<Partial<Record<IndustryId, IndustryDiscoveryStatus>>>({});
  const [installed, setInstalled] = useState<Array<{ industryId: IndustryId; version: string; entryPoint: string }>>([]);
  const [releaseError, setReleaseError] = useState('');
  const [registryRetry, setRegistryRetry] = useState(0);
  const [registryBusy, setRegistryBusy] = useState(false);
  useEffect(() => { if (selectedIndustry) setSelected(selectedIndustry); }, [selectedIndustry]);
  const [downloadSnapshot, setDownloadSnapshot] = useState<IndustryDownloadSnapshot | null>(null);
  const [installSnapshot, setInstallSnapshot] = useState<IndustryInstallSnapshot | null>(null);
  const localDevelopment = import.meta.env.DEV;
  const manifest = useMemo(() => industryPackageCatalog.find((item) => item.industryId === selected), [selected]);
  const resolution = manifest ? resolveIndustryPackage(manifest, localDevelopment ? 'development' : 'production') : { status: 'NOT_PUBLISHED' as const, sourcePath: null };
  const beverageSourceAvailable = localDevelopment && window.desktopBridge?.beverageDevelopmentSource === true;
  const locallyAvailable = selected === 'BEVERAGE_WATER_MANUFACTURING'
    ? beverageSourceAvailable
    : resolution.status === 'AVAILABLE_LOCALLY';
  const useLocalSource = localDevelopment && locallyAvailable;
  const releaseManifest = releases.find((item) => item.industryId === selected);
  const installedPackage = installed.find((item) => item.industryId === selected);
  const bundled = (selected === 'SCHOOL_MANAGEMENT' && window.desktopBridge?.bundledSchool) || (selected === 'BUILDERS_STOCK_MANAGEMENT' && window.desktopBridge?.bundledBuilders);
  const readyLocally = Boolean(bundled || installedPackage);
  const platformName = window.desktopBridge?.platform === 'win32' ? 'windows' : 'macos';
  const architecture = window.desktopBridge?.architecture === 'arm64' ? 'arm64' : 'x64';
  const releaseAsset = releaseManifest?.assets.find((asset) => (asset.operatingSystem === platformName || asset.operatingSystem === 'all') && (asset.architecture === architecture || asset.architecture === 'all'));
  const selectedDiscovery = selected ? discoveryStatuses[selected] : undefined;
  const canContinue = Boolean(selected) && (useLocalSource || Boolean(readyLocally || releaseAsset));
  useEffect(() => {
    if (!window.desktopBridge?.industry) return;
    let alive = true;
    setRegistryBusy(true);
    void window.desktopBridge.industry.installed().then(existing => {
      if (alive) setInstalled(existing);
    }).catch(reason => { if (alive) setReleaseError(String(reason)); });
    void window.desktopBridge.industry.available().then((result) => {
      if (!alive) return;
      setReleases(result.packages);
      setDiscoveryStatuses(result.statuses);
      setReleaseError('');
    }).catch((reason) => {
      if (alive) setReleaseError(reason instanceof Error ? reason.message : 'Unable to load the signed package registry.');
    }).finally(() => {
      if (alive) setRegistryBusy(false);
    });
    const unsubscribe = window.desktopBridge.industry.onDownloadProgress((snapshot: PackageTransferSnapshot) => {
      if (!alive || snapshot.industryId !== selected) return;
      setDownloadSnapshot({ state: snapshot.state === 'cancelled' ? 'failed' : snapshot.state, percent: snapshot.percent, transferredBytes: snapshot.transferredBytes, totalBytes: snapshot.totalBytes, bytesPerSecond: snapshot.bytesPerSecond, secondsRemaining: snapshot.secondsRemaining, error: snapshot.error ?? (snapshot.state === 'cancelled' ? 'Download cancelled.' : undefined) });
    });
    return () => { alive = false; unsubscribe(); };
  }, [selected, registryRetry]);
  const continueSetup = async (installUpdate = false) => {
    if (busy || !canContinue || !selected) return;
    if (!useLocalSource && !bundled && (!readyLocally || installUpdate)) {
      if (!window.desktopBridge?.industry) { setReleaseError('The secure desktop package service is unavailable.'); return; }
      if (!releaseAsset || !releaseManifest) { setReleaseError(`No signed ${platformName} ${architecture} package is published for this industry.`); return; }
      setDownloadSnapshot({ state: 'downloading', percent: 0, transferredBytes: 0, totalBytes: releaseAsset.packageSizeBytes, bytesPerSecond: null, secondsRemaining: null });
      setPage('download');
      try { await window.desktopBridge.industry.download(selected); }
      catch (reason) {
        const message = reason instanceof Error ? reason.message : 'Package download failed.';
        setReleaseError(message);
        setDownloadSnapshot((current) => current ? { ...current, state: 'failed', error: message } : current);
      }
      return;
    }
    setBusy(true);
    try { await onContinue(selected); } finally { setBusy(false); }
  };
  const startInstall = async () => {
    if (!selected) return;
    const bridge = window.desktopBridge?.industry;
    if (!bridge) return;
    let details: { installLocation: string; requiredBytes: number; availableBytes: number };
    try { details = await bridge.installationDetails(selected); }
    catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to inspect installation disk space.';
      setInstallSnapshot({ percent: 0, currentTask: message, installLocation: 'Unavailable', requiredBytes: null, availableBytes: null, error: message, steps: [] });
      setPage('install');
      return;
    }
    const stageNames = ['Checking downloaded package checksum', 'Verifying release signature and compatibility', 'Checking archive paths and file types', 'Extracting verified package into staging', 'Validating industry package entry point', 'Registering installed industry package'];
    setInstallSnapshot({ percent: 0, currentTask: 'Starting verified installation…', installLocation: details.installLocation, requiredBytes: details.requiredBytes, availableBytes: details.availableBytes, steps: stageNames.map((label, index) => ({ id: String(index), label, status: 'pending' })) });
    setPage('install');
    const unsubscribe = bridge.onInstallProgress((message) => {
      if (message.industryId !== selected) return;
      setInstallSnapshot((current) => {
        if (!current) return current;
        const activeIndex = Math.max(0, stageNames.findIndex((name) => message.step.toLowerCase().includes(name.toLowerCase().slice(0, 12))));
        return { ...current, currentTask: message.step, percent: message.percent, steps: current.steps.map((step, index) => ({ ...step, status: index < activeIndex ? 'complete' : index === activeIndex ? (message.percent >= 100 ? 'complete' : 'running') : 'pending', progress: index === activeIndex ? message.percent : undefined })) };
      });
    });
    try {
      const result = await bridge.install(selected);
      setInstalled((current) => [...current.filter((item) => item.industryId !== selected), { industryId: selected, version: result.version, entryPoint: result.entryPoint }]);
      setInstallSnapshot((current) => current ? { ...current, percent: 100, steps: current.steps.map((step) => ({ ...step, status: 'complete' })) } : current);
    } catch (reason) {
      setInstallSnapshot((current) => current ? { ...current, error: reason instanceof Error ? reason.message : 'Package installation failed.' } : current);
    } finally { unsubscribe(); }
  };
  const packageStatus = (id: LauncherIndustry) => {
    const item = industryPackageCatalog.find((entry) => entry.industryId === id);
    return item ? resolveIndustryPackage(item, localDevelopment ? 'development' : 'production').status : 'NOT_PUBLISHED';
  };

  if (page === 'download' && selected && downloadSnapshot && releaseManifest) return <IndustryDownloadProgressPage industry={selected} version={releaseManifest.version} platforms={releaseManifest.assets.map((asset) => asset.operatingSystem === 'all' ? 'All operating systems' : `${asset.operatingSystem === 'macos' ? 'macOS' : 'Windows'} ${asset.architecture === 'all' ? '' : asset.architecture}`.trim())} snapshot={downloadSnapshot} onBack={() => { void window.desktopBridge?.industry.cancelDownload(); setPage('welcome'); }} onPause={() => { void window.desktopBridge?.industry.pauseDownload(); }} onResume={() => { void window.desktopBridge?.industry.resumeDownload(); }} onRetry={() => { void window.desktopBridge?.industry.retryDownload(); }} onContinue={() => void startInstall()} />;
  if (page === 'install' && selected && installSnapshot && releaseManifest) return <IndustryInstallProgressPage industry={selected} version={releaseManifest.version} snapshot={installSnapshot} onBack={() => setPage('download')} onRetry={() => void startInstall()} onContinue={() => { setPage('welcome'); setBusy(true); void onContinue(selected).finally(() => setBusy(false)); }} />;

  return <main className="suite-welcome">
    <header className="suite-welcome-banner"><ProductLogo className="suite-welcome-product-logo" /><div><h1>YenkasaBusinessSuite</h1><p>One Platform. Multiple Business Applications.</p>{window.desktopBridge?.version && <small>Version {window.desktopBridge.version}</small>}</div></header>
    <section className="suite-welcome-panel">
      <aside className="suite-welcome-intro">
        <div className="suite-welcome-laptop"><div><ProductLogo className="suite-welcome-hero-logo" /><span><Layers3 /><Cloud /><Factory /></span></div></div>
        <h2>Welcome to<br />YenkasaBusinessSuite</h2>
        <p>Select your business, configure your database and set up your organization to get started.</p>
        <div className="suite-welcome-benefits"><div><i><Layers3 size={23} /></i><span><strong>Multiple Business Solutions</strong><small>Choose from specialized business applications.</small></span></div><div><i><Cloud size={24} /></i><span><strong>Works Online &amp; Offline</strong><small>Keep working even without internet.</small></span></div><div><i><Check size={24} /></i><span><strong>Secure &amp; Reliable</strong><small>Your data is safe with local and cloud backup.</small></span></div></div>
      </aside>
      <section className="suite-welcome-select">
        <div className="suite-welcome-steps"><div className="active"><b>1</b><strong>Select Business</strong></div><ChevronRight /><div><b>2</b><strong>Database Configuration</strong></div><ChevronRight /><div><b>3</b><strong>Business Setup</strong></div></div>
        <div className="suite-welcome-heading"><h2>Choose Your Business Application</h2><p>Select the business that best fits your organization.</p></div>
        <div className="suite-welcome-options" role="radiogroup" aria-label="Available business applications">
          {options.map(({ id, name, description, icon: Icon }) => {
            const status = packageStatus(id);
            const releaseExists = releases.some((item) => item.industryId === id);
            const installedExists = installed.some((item) => item.industryId === id);
            const bundledOption = (id === 'SCHOOL_MANAGEMENT' && window.desktopBridge?.bundledSchool) || (id === 'BUILDERS_STOCK_MANAGEMENT' && window.desktopBridge?.bundledBuilders);
            const localSource = id === 'BEVERAGE_WATER_MANUFACTURING'
              ? beverageSourceAvailable
              : localDevelopment && status === 'AVAILABLE_LOCALLY';
            const available = bundledOption || localSource || releaseExists;
            const discovery = discoveryStatuses[id];
            const discoveryLabel = discovery?.status === 'network-error' ? 'Connection Error'
              : discovery?.status === 'incompatible' ? 'Incompatible'
                : discovery?.status === 'verification-failed' ? 'Verification Failed'
                  : discovery?.status === 'unpublished' ? 'Not Published'
                    : discovery?.status === 'available' ? 'Available for Download'
                      : registryBusy ? 'Checking…' : 'Not Published';
            const statusLabel = localSource ? 'Available Locally' : installedExists ? 'Installed Locally' : bundledOption ? 'Included with Business Suite' : discoveryLabel;
            return <button type="button" role="radio" aria-checked={selected === id} key={id} className={`suite-welcome-option ${selected === id ? 'selected' : ''}`} disabled={busy} onClick={() => setSelected(id)}><Icon size={47} /><span><strong>{name}</strong><small>{description}</small></span><i className={available || installedExists ? 'available' : ''}>{(available || installedExists) && <Check size={13} />}{statusLabel}</i><b>{selected === id && <Check size={14} />}</b></button>;
          })}
          {comingSoon.map(({ name, description, icon: Icon }) => <div key={name} className="suite-welcome-option coming-soon" aria-disabled="true"><Icon size={43} /><span><strong>{name}</strong><small>{description}</small></span><i>Coming Soon</i><b /></div>)}
        </div>
        {!useLocalSource && !canContinue && <div className="suite-welcome-release-note" role="status"><span>{releaseError || selectedDiscovery?.message || (selectedDiscovery?.status === 'network-error' ? 'Could not contact the industry package service.' : selectedDiscovery?.status === 'incompatible' ? `A published release does not support this Suite version or ${platformName} ${architecture}.` : selectedDiscovery?.status === 'verification-failed' ? 'A release was returned, but its signature or metadata could not be verified.' : selectedDiscovery?.status === 'unpublished' ? 'No signed release is currently published for this industry.' : releaseManifest && !releaseAsset ? `No compatible ${platformName} ${architecture} release asset is published.` : manifestBlockReason(manifest))}{online ? '' : ' Connect to the internet when a package release is available.'}</span>{(releaseError || selectedDiscovery?.status === 'network-error') && <button type="button" disabled={registryBusy} onClick={() => { setReleaseError(''); setRegistryRetry((current) => current + 1); }}>{registryBusy ? 'Retrying…' : 'Retry connection'}</button>}</div>}
        <button type="button" className="suite-welcome-continue" aria-busy={busy} disabled={busy || !canContinue} onClick={() => void continueSetup()}>{busy ? 'Loading workspace…' : !useLocalSource && !readyLocally ? 'Download & Install' : 'Continue'} {busy ? <LoaderCircle size={22} className="workspace-loading-spinner" /> : <ChevronRight size={22} />}</button>
        {busy && <div role="status" aria-live="polite" className="suite-welcome-footer-note">Please wait while your workspace is being prepared.</div>}
        <style>{`@keyframes workspace-loading-spin { to { transform: rotate(360deg); } } .workspace-loading-spinner { animation: workspace-loading-spin 1s linear infinite; } .suite-welcome-continue[aria-busy=true] { cursor: wait; } .suite-welcome-continue:active:not(:disabled) { transform: scale(.98); } @media(prefers-reduced-motion:reduce){.workspace-loading-spinner{animation:none}}`}</style>
        {!useLocalSource && readyLocally && selected !== 'BUILDERS_STOCK_MANAGEMENT' && releaseAsset && releaseManifest &&
          releaseManifest.version !== installedPackage?.version && <button type="button" disabled={busy}
            onClick={() => void continueSetup(true)}>Install industry update {releaseManifest.version}</button>}
        <div className="suite-welcome-footer-note">{localDevelopment ? 'Local development: industry source is loaded directly; package download and installation are skipped.' : readyLocally ? 'This industry can open from local files.' : online ? 'An internet connection is needed for the initial industry package download.' : 'Offline mode: installed industry applications remain available locally.'}</div>
      </section>
    </section>
    <button type="button" className="suite-welcome-help" onClick={onHelp}>Help &amp; Support</button>
  </main>;
}

function manifestBlockReason(manifest: IndustryPackageManifest | undefined) {
  if (!manifest) return 'No package record exists for this industry.';
  const missing = [!manifest.downloadUrl && 'download URL', !manifest.sha256 && 'SHA-256 checksum', !manifest.signature.value && 'digital signature', !manifest.signature.publicKeyId && 'trusted key ID'].filter(Boolean);
  return missing.length ? `This industry release is not ready: missing ${missing.join(', ')}.` : 'The package manager is not available in this installation.';
}
