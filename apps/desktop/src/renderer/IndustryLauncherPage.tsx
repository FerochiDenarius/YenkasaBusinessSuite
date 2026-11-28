import { useState } from 'react';
import { Blocks, Check, ChevronRight, Cloud, Factory, GraduationCap, Layers3, Sprout } from 'lucide-react';
import type { IndustryProfile } from './api';
import { industryPackageCatalog, resolveIndustryPackage } from '@yenkasa/industry-registry';

type IndustryOption = { id: IndustryProfile; name: string; description: string; icon: typeof Factory; local: boolean };
const options: IndustryOption[] = [
  { id: 'SCHOOL_MANAGEMENT', name: 'School Management', description: 'Manage students, teachers, fees, attendance, examinations and more.', icon: GraduationCap, local: true },
  { id: 'BLOCK_FACTORY_MANUFACTURING', name: 'Block Factory Manufacturing', description: 'Manage block production, raw materials, stock, sales and accounts.', icon: Factory, local: true },
];
const comingSoon = [
  { name: 'Farm Management', description: 'Manage farm operations, crop production and sales.', icon: Sprout },
  { name: 'Drinks Manufacturing', description: 'Manage beverage production, packaging and distribution.', icon: Blocks },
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
  const resolution = (industry: IndustryProfile) => {
    const manifest = industryPackageCatalog.find((item) => item.industryId === industry);
    return manifest ? resolveIndustryPackage(manifest, localDevelopment ? 'development' : 'production') : { status: 'NOT_PUBLISHED' as const, sourcePath: null };
  };
  const selectedReady = resolution(selected).status === 'AVAILABLE_LOCALLY';
  const launch = async () => {
    if (!selectedReady) return;
    setBusy(true);
    try { await onContinue(selected); } finally { setBusy(false); }
  };

  return <main className="industry-welcome">
    <div className="industry-welcome-banner"><div className="industry-cube-logo"><Blocks size={35} /></div><div><h1>YenkasaBusinessSuite</h1><p>One Platform. Multiple Business Applications.</p></div></div>
    <section className="industry-welcome-panel">
      <aside className="industry-welcome-aside"><div className="industry-laptop-art"><div className="industry-laptop-screen"><div className="industry-cube-logo small"><Blocks size={26} /></div><span><Layers3 size={16} /><GraduationCap size={16} /><Factory size={16} /></span></div><div className="industry-laptop-base" /></div><h2>Welcome to<br />YenkasaBusinessSuite</h2><p>Select your business, configure your database and set up your organization to get started.</p><div className="industry-benefits"><div><span><Layers3 /></span><div><strong>Multiple Business Solutions</strong><small>Choose from specialized business applications.</small></div></div><div><span><Cloud /></span><div><strong>Works Online &amp; Offline</strong><small>Keep working without internet.</small></div></div><div><span><Check /></span><div><strong>Secure &amp; Reliable</strong><small>Your data stays in your local database and syncs when available.</small></div></div></div></aside>
      <section className="industry-welcome-selection">
        <div className="industry-setup-steps"><div className="current"><b>1</b><strong>Select Business</strong></div><i><ChevronRight /></i><div><b>2</b><strong>Database Configuration</strong></div><i><ChevronRight /></i><div><b>3</b><strong>Business Setup</strong></div></div>
        <div className="industry-choice-heading"><h2>Choose Your Business Application</h2><p>Select the business that best fits your organization.</p></div>
        <div className="industry-options" role="radiogroup" aria-label="Available industry applications">
          {options.map(({ id, name, description, icon: Icon }) => { const state = resolution(id).status; const available = state === 'AVAILABLE_LOCALLY'; return <button type="button" role="radio" aria-checked={selected === id} key={id} className={`industry-option ${selected === id ? 'selected' : ''} ${id === 'SCHOOL_MANAGEMENT' ? 'school' : 'factory'} ${!available ? 'unavailable' : ''}`} onClick={() => available && setSelected(id)} disabled={!available}><Icon className="industry-option-icon" size={44} /><span className="industry-option-copy"><strong>{name}</strong><small>{description}</small></span><span className={available ? 'industry-package-status' : 'industry-coming-badge'}>{available && <i />}{available ? 'Available Locally' : state === 'DOWNLOAD_REQUIRED' ? 'Download required' : 'Not published'}</span><span className="industry-radio">{selected === id && <i />}</span></button>; })}
          {comingSoon.map(({ name, description, icon: Icon }) => <div key={name} className="industry-option unavailable" aria-disabled="true"><Icon className="industry-option-icon" size={42} /><span className="industry-option-copy"><strong>{name}</strong><small>{description}</small></span><span className="industry-coming-badge">Coming Soon</span><span className="industry-radio" /></div>)}
        </div>
        <div className="industry-welcome-actions"><span className={online ? 'industry-online' : 'industry-offline'}><i />{online ? 'Network available' : 'Offline · Local packages ready'}</span><button type="button" className="industry-continue" onClick={() => void launch()} disabled={busy || !selectedReady}>{busy ? 'Opening…' : 'Continue'} <ChevronRight size={22} /></button></div>
      </section>
    </section>
    <footer className="industry-welcome-footer"><span>v1.0.0 · Local-first industry applications</span><button type="button" onClick={onHelp}>Help &amp; support</button></footer>
  </main>;
}
