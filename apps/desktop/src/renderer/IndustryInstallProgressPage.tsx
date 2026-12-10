import { Check, ChevronLeft, ChevronRight, Circle, Cog, Download, FolderOpen, Info, LoaderCircle, Settings } from 'lucide-react';
import type { IndustryProfile } from './api';
import { ProductLogo } from './ProductLogo';

export type IndustryInstallStep = {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'complete' | 'failed';
  progress?: number;
};

export type IndustryInstallSnapshot = {
  percent: number;
  currentTask: string;
  steps: IndustryInstallStep[];
  installLocation: string;
  requiredBytes: number | null;
  availableBytes: number | null;
  error?: string;
};

type InstallableIndustry = IndustryProfile | 'BEVERAGE_WATER_MANUFACTURING';

const labels: Record<InstallableIndustry, string> = {
  BUILDERS_STOCK_MANAGEMENT: 'Builders Stock Management',
  SCHOOL_MANAGEMENT: 'School Management',
  BLOCK_FACTORY_MANUFACTURING: 'Block Factory Manufacturing',
  BEVERAGE_WATER_MANUFACTURING: 'Drinks Manufacturing',
};

export function IndustryInstallProgressPage({
  industry,
  version,
  snapshot,
  onBack,
  onChooseLocation,
  onRetry,
  onContinue,
}: {
  industry: InstallableIndustry;
  version: string;
  snapshot: IndustryInstallSnapshot;
  onBack: () => void;
  onChooseLocation?: () => void;
  onRetry?: () => void;
  onContinue: () => void;
}) {
  const failed = Boolean(snapshot.error) || snapshot.steps.some((step) => step.status === 'failed');
  const canContinue = !failed && snapshot.percent >= 100 && snapshot.steps.every((step) => step.status === 'complete');
  return <main className="suite-installer">
    <InstallerRail activeStep={2} industry={labels[industry]} />
    <section className="suite-installer-main">
      <header className="suite-installer-title"><span><Settings size={31} /></span><div><h1>Install {labels[industry]}</h1><p>Set up this application on the computer.</p></div></header>
      <div className="suite-install-layout">
        <section className="suite-installer-card suite-install-progress-card">
          <header><span><Download size={25} /></span><div><h2>Installation Progress</h2><p>{failed ? 'Installation could not finish.' : canContinue ? 'Installation completed.' : 'Installing package components. Keep this window open.'}</p></div></header>
          <div className="suite-install-progress-bar" role="progressbar" aria-valuenow={snapshot.percent} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${Math.max(0, Math.min(snapshot.percent, 100))}%` }} /><b>{Math.round(snapshot.percent)}%</b></div>
          <p className="suite-install-task">{snapshot.currentTask}</p>
          <div className="suite-install-step-list">{snapshot.steps.map((step) => <div key={step.id} className={`suite-install-step ${step.status}`}><span className="suite-install-step-icon">{step.status === 'complete' ? <Check size={15} /> : step.status === 'running' ? <LoaderCircle size={16} className="spin" /> : step.status === 'failed' ? <Info size={15} /> : <Circle size={14} />}</span><strong>{step.label}</strong><span>{step.status === 'complete' ? 'Completed' : step.status === 'running' ? `${Math.round(step.progress ?? snapshot.percent)}%` : step.status === 'failed' ? 'Failed' : 'Pending'}</span></div>)}</div>
          {snapshot.error && <div className="suite-install-error" role="alert">{snapshot.error}</div>}
        </section>
        <aside className="suite-install-aside">
          <section className="suite-installer-card"><header><Info size={22} /><h2>Installation Details</h2></header><dl><div><dt>Module</dt><dd>{labels[industry]}</dd></div><div><dt>Version</dt><dd>{version || '—'}</dd></div><div><dt>Install location</dt><dd className="suite-install-location">{snapshot.installLocation || 'Not selected'}{onChooseLocation && <button type="button" aria-label="Choose install location" onClick={onChooseLocation}><FolderOpen size={17} /></button>}</dd></div><div><dt>Disk space</dt><dd>{formatBytes(snapshot.requiredBytes)} required<br /><span>{formatBytes(snapshot.availableBytes)} available</span></dd></div></dl></section>
          <section className="suite-installer-card suite-install-includes"><header><Check size={21} /><h2>Included</h2></header>{['Industry application', 'Local database services', 'Offline operation', 'Cloud synchronization support'].map((item) => <span key={item}><Check size={15} />{item}</span>)}</section>
        </aside>
      </div>
      <footer className="suite-installer-actions"><button className="suite-secondary-action" type="button" onClick={onBack}><ChevronLeft size={17} /> Back</button>{failed ? <button className="suite-primary-action" type="button" onClick={onRetry}>{'Retry Installation'} <ChevronRight size={19} /></button> : <button className="suite-primary-action" type="button" disabled={!canContinue} onClick={onContinue}>Next: Configure System <ChevronRight size={19} /></button>}</footer>
    </section>
  </main>;
}

export function InstallerRail({ activeStep, industry }: { activeStep: number; industry: string }) {
  const steps = ['Download Package', 'Install Application', 'Configure System', 'Complete'];
  return <aside className="suite-installer-rail"><div className="suite-installer-brand"><ProductLogo className="suite-installer-product-logo" /><strong>Yenkasa<br />BusinessSuite</strong></div><nav aria-label="Installation steps">{steps.map((label, index) => <div key={label} className={activeStep === index + 1 ? 'active' : index + 1 < activeStep ? 'done' : 'locked'}><b>{index + 1 < activeStep ? <Check size={16} /> : index + 1}</b><span>{label}</span></div>)}</nav><div className="suite-installer-rail-feature"><div className="suite-installer-illustration"><Cog size={39} /></div><strong>Installing {industry}<br />application package</strong><span><Check size={15} /> Local-first app</span><span><Check size={15} /> Safe package setup</span><span><Check size={15} /> Ready to configure</span></div><div className="suite-installer-wave" /></aside>;
}

export function formatBytes(value: number | null) {
  if (value === null || !Number.isFinite(value) || value < 0) return '—';
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(value >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
}
