import { useMemo, useState } from 'react';
import { Blocks, Check, ChevronRight, Cloud, Factory, GraduationCap, Layers3, Sprout, Wine } from 'lucide-react';
import type { IndustryPackageManifest } from '@yenkasa/industry-registry';
import { industryPackageCatalog, resolveIndustryPackage } from '@yenkasa/industry-registry';
import type { IndustryProfile } from './api';

type IndustryOption = { id: IndustryProfile; name: string; description: string; icon: typeof Factory };
const options: IndustryOption[] = [
  { id: 'SCHOOL_MANAGEMENT', name: 'School Management', description: 'Manage students, teachers, fees, attendance, examinations and more.', icon: GraduationCap },
  { id: 'BLOCK_FACTORY_MANUFACTURING', name: 'Block Factory Manufacturing', description: 'Manage block production, raw materials, stock, sales and accounts.', icon: Factory },
];
const comingSoon = [
  { name: 'Farm Management', description: 'Manage farm operations, crop production and sales.', icon: Sprout },
  { name: 'Drinks Manufacturing', description: 'Manage beverage production, packaging and distribution.', icon: Wine },
];

export function IndustryLauncherPage({
  selectedIndustry,
  online,
  onContinue,
  onHelp,
}: {
  selectedIndustry: IndustryProfile | '';
  online: boolean;
  onContinue: (industry: IndustryProfile) => void;
  onHelp: () => void;
}) {
  const [selected, setSelected] = useState<IndustryProfile>(selectedIndustry || 'SCHOOL_MANAGEMENT');
  const [busy, setBusy] = useState(false);
  const localDevelopment = import.meta.env.DEV;
  const manifest = useMemo(() => industryPackageCatalog.find((item) => item.industryId === selected), [selected]);
  const resolution = manifest ? resolveIndustryPackage(manifest, localDevelopment ? 'development' : 'production') : { status: 'NOT_PUBLISHED' as const, sourcePath: null };
  const locallyAvailable = resolution.status === 'AVAILABLE_LOCALLY';
  const canContinue = locallyAvailable;
  const continueSetup = async () => {
    if (!canContinue) return;
    setBusy(true);
    try { await onContinue(selected); } finally { setBusy(false); }
  };
  const packageStatus = (id: IndustryProfile) => {
    const item = industryPackageCatalog.find((entry) => entry.industryId === id);
    return item ? resolveIndustryPackage(item, localDevelopment ? 'development' : 'production').status : 'NOT_PUBLISHED';
  };

  return <main className="suite-welcome">
    <header className="suite-welcome-banner"><div className="suite-welcome-logo"><Blocks size={45} /></div><div><h1>YenkasaBusinessSuite</h1><p>One Platform. Multiple Business Applications.</p></div></header>
    <section className="suite-welcome-panel">
      <aside className="suite-welcome-intro">
        <div className="suite-welcome-laptop"><div><Blocks size={44} /><span><Layers3 /><Cloud /><Factory /></span></div></div>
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
            const available = status === 'AVAILABLE_LOCALLY';
            return <button type="button" role="radio" aria-checked={selected === id} key={id} className={`suite-welcome-option ${selected === id ? 'selected' : ''}`} onClick={() => setSelected(id)}><Icon size={47} /><span><strong>{name}</strong><small>{description}</small></span><i className={available ? 'available' : ''}>{available && <Check size={13} />}{available ? 'Available Locally' : status === 'DOWNLOAD_REQUIRED' ? 'Download Available' : 'Not Published'}</i><b>{selected === id && <Check size={14} />}</b></button>;
          })}
          {comingSoon.map(({ name, description, icon: Icon }) => <div key={name} className="suite-welcome-option coming-soon" aria-disabled="true"><Icon size={43} /><span><strong>{name}</strong><small>{description}</small></span><i>Coming Soon</i><b /></div>)}
        </div>
        {!localDevelopment && !locallyAvailable && <div className="suite-welcome-release-note" role="status">{manifestBlockReason(manifest)}{online ? '' : ' Connect to the internet when a package release is available.'}</div>}
        <button type="button" className="suite-welcome-continue" disabled={busy || !canContinue} onClick={() => void continueSetup()}>{busy ? 'Opening…' : 'Continue'} <ChevronRight size={22} /></button>
        <div className="suite-welcome-footer-note">{localDevelopment ? 'Local development: industry source is loaded directly; package download and installation are skipped.' : online ? 'An internet connection is needed for the initial industry package download.' : 'Offline mode: installed industry applications remain available locally.'}</div>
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
