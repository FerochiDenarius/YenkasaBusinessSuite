import { useEffect, useState } from 'react';
import { ArrowDownToLine, Check, RefreshCw, ShieldCheck } from 'lucide-react';
import type { UpdateState } from '../update-types';
import './update-screen.css';
import { ProductLogo } from './ProductLogo';

const titles: Record<UpdateState['phase'], string> = {
  checking: 'Checking for Updates…',
  current: 'You’re up to date',
  available: 'Update Available',
  downloading: 'Downloading Update…',
  verifying: 'Verifying Update…',
  installing: 'Installing Update…',
  error: 'Update Check Incomplete',
  unavailable: 'Updates Unavailable',
};

export function UpdateScreen() {
  const bridge = window.desktopBridge?.updates;
  const [state, setState] = useState<UpdateState | null>(null);
  useEffect(() => {
    if (!bridge) return;
    const unsubscribe = bridge.subscribe(setState);
    void bridge.state().then(setState);
    return unsubscribe;
  }, [bridge]);
  const phase = state?.phase ?? 'checking';
  const release = state?.release;
  const busy = ['checking', 'downloading', 'verifying', 'installing'].includes(phase);
  const description = state?.message ?? {
    checking: 'Connecting to Yenkasa Update Server and scanning for a newer version.',
    current: 'This installation has the latest available staging release.',
    available: 'A newer version of Yenkasa Business Suite is available.',
    downloading: 'Downloading the signed Windows installer.',
    verifying: 'Checking the release signature and installer checksum.',
    installing: 'The app will close automatically. Approve the Windows prompt when it appears, and Business Suite will reopen after installation.',
    error: '',
    unavailable: 'This updater is available in the installed Windows x64 staging build.',
  }[phase];

  return <main className="core-update">
    <header><ProductLogo className="core-update-product-logo" /><div><strong>Yenkasa</strong><span>Business Suite</span></div></header>
    <section aria-live="polite" className="core-update-status">
      {phase === 'current' ? <Check /> : <RefreshCw />}
      <div><h1>{titles[phase]}</h1><p>{description}</p></div>
    </section>
    {phase === 'downloading' && <progress aria-label="Download progress" max={100} value={state?.percent ?? 0} />}
    <div className="core-update-details">
      <section>
        <h2>Version details</h2>
        <dl><dt>Current version</dt><dd>{state ? 'v' + state.current : '—'}</dd>
          {release && <><dt>New version</dt><dd>v{release.version}</dd>
            <dt>Download size</dt><dd>{(release.size / 1024 ** 2).toFixed(1)} MB</dd></>}</dl>
      </section>
      {release && <section><h2>What’s New in v{release.version}</h2><p>{release.notes || 'Release notes are unavailable.'}</p></section>}
    </div>
    <footer>
      <div className="core-update-actions">
        <button disabled={busy && phase !== 'checking'} onClick={() => window.close()}>{phase === 'available' ? 'Remind Me Later' : 'Close'}</button>
        {phase === 'available' && <button className="core-update-primary" onClick={() => void bridge?.install()}><ArrowDownToLine size={18} /> Download and Install Update</button>}
        {!busy && ['error', 'current'].includes(phase) && <button className="core-update-primary" onClick={() => void bridge?.retry()}>Check Again</button>}
      </div>
      <p><ShieldCheck size={18} /> Business records and settings stay in your existing profile.</p>
    </footer>
  </main>;
}
