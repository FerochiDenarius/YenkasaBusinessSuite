import { useMemo } from 'react';
import { Check, ChevronLeft, ChevronRight, Download, Info, Pause, Play, RotateCcw } from 'lucide-react';
import type { IndustryProfile } from './api';
import { formatBytes, InstallerRail } from './IndustryInstallProgressPage';

export type IndustryDownloadSnapshot = {
  state: 'downloading' | 'paused' | 'complete' | 'failed';
  percent: number;
  transferredBytes: number;
  totalBytes: number | null;
  bytesPerSecond: number | null;
  secondsRemaining: number | null;
  error?: string;
};

type DownloadableIndustry = IndustryProfile | 'BEVERAGE_WATER_MANUFACTURING';

const names: Record<DownloadableIndustry, string> = {
  BUILDERS_STOCK_MANAGEMENT: 'Builders Stock Management',
  SCHOOL_MANAGEMENT: 'School Management',
  BLOCK_FACTORY_MANUFACTURING: 'Block Factory Manufacturing',
  BEVERAGE_WATER_MANUFACTURING: 'Drinks Manufacturing',
};

export function IndustryDownloadProgressPage({
  industry,
  version,
  platforms,
  snapshot,
  onBack,
  onPause,
  onResume,
  onRetry,
  onContinue,
}: {
  industry: DownloadableIndustry;
  version: string;
  platforms: string[];
  snapshot: IndustryDownloadSnapshot;
  onBack: () => void;
  onPause: () => void;
  onResume: () => void;
  onRetry: () => void;
  onContinue: () => void;
}) {
  const safePercent = Math.max(0, Math.min(100, snapshot.percent));
  const complete = snapshot.state === 'complete' && safePercent === 100;
  const failed = snapshot.state === 'failed';
  const status = useMemo(() => {
    if (failed) return 'Download failed. Check the connection and retry.';
    if (complete) return 'Download complete. The package is ready for verification and installation.';
    if (snapshot.state === 'paused') return 'Download paused.';
    return `Downloading ${names[industry]} package…`;
  }, [complete, failed, industry, snapshot.state]);

  return <main className="suite-installer">
    <InstallerRail activeStep={1} industry={names[industry]} />
    <section className="suite-installer-main">
      <header className="suite-installer-title"><span><Download size={31} /></span><div><h1>Download Business Suite Package</h1><p>Downloading the selected application for this computer.</p></div></header>
      <div className="suite-installer-columns">
        <section className="suite-installer-primary">
          <section className="suite-installer-card suite-download-progress-card" aria-live="polite">
            <header><span><Download size={25} /></span><div><h2>Download Progress</h2><p>{status}</p></div></header>
            <div className="suite-download-meter" role="progressbar" aria-label="Package download progress" aria-valuenow={safePercent} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${safePercent}%` }} /><b>{Math.round(safePercent)}%</b></div>
            <div className="suite-download-stats"><span>{formatBytes(snapshot.transferredBytes)} of {formatBytes(snapshot.totalBytes)}</span><i>•</i><span>{snapshot.bytesPerSecond === null ? 'Speed unavailable' : `${formatBytes(snapshot.bytesPerSecond)}/s`}</span><i>•</i><span>{snapshot.secondsRemaining === null ? 'Time remaining unavailable' : `${snapshot.secondsRemaining} sec remaining`}</span>
              {snapshot.state === 'downloading' && <button type="button" aria-label="Pause download" onClick={onPause}><Pause size={18} /></button>}
              {snapshot.state === 'paused' && <button type="button" aria-label="Resume download" onClick={onResume}><Play size={18} /></button>}
            </div>
            {failed && <div className="suite-install-error" role="alert"><Info size={17} />{snapshot.error || 'The package download did not complete.'}</div>}
            {complete && <div className="suite-download-complete"><Check size={18} /> Download finished. Integrity and signature checks are required before installation.</div>}
          </section>
          <section className="suite-installer-card suite-download-security-note"><Info size={19} /><p>The application verifies the package checksum, signature and platform compatibility before installing it.</p></section>
        </section>
        <aside className="suite-installer-details">
          <section className="suite-installer-card"><header><Info size={22} /><h2>Package Details</h2></header><div className="suite-package-name"><span><Download size={29} /></span><strong>{names[industry]}</strong></div><dl><div><dt>Version</dt><dd>{version || '—'}</dd></div><div><dt>Download size</dt><dd>{formatBytes(snapshot.totalBytes)}</dd></div><div><dt>Platform</dt><dd>{platforms.length ? platforms.join(' & ') : '—'}</dd></div><div><dt>Downloaded</dt><dd>{formatBytes(snapshot.transferredBytes)}</dd></div></dl></section>
          <section className="suite-installer-card suite-requirements"><header><Check size={21} /><h2>Included</h2></header>{['Industry application', 'Local SQLite services', 'Offline operation', 'Cloud sync support'].map((item) => <div key={item}><Check size={16} /><span>{item}</span></div>)}</section>
        </aside>
      </div>
      <footer className="suite-installer-actions"><button className="suite-secondary-action" type="button" onClick={onBack}><ChevronLeft size={17} /> Back</button><div>{failed && <button className="suite-secondary-action" type="button" onClick={onRetry}><RotateCcw size={16} /> Retry download</button>}<button className="suite-primary-action" type="button" disabled={!complete} onClick={onContinue}>Next: Install Package <ChevronRight size={19} /></button></div></footer>
    </section>
  </main>;
}
