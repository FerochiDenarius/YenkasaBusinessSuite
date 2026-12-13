import { useEffect, useState } from 'react';
import { CheckCircle2, Cloud, CloudOff, Database, RefreshCw, TriangleAlert } from 'lucide-react';
import { schoolSyncApi, type SchoolSyncStatus } from '../../renderer/api';
import './school-sync.css';

export function SchoolSyncPage({ online, onStatus }: { online: boolean; onStatus: (value: SchoolSyncStatus) => void }) {
  const [status, setStatus] = useState<SchoolSyncStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function refresh() {
    try { const value = await schoolSyncApi.status(); setStatus(value); onStatus(value); }
    catch (reason) { setMessage(reason instanceof Error ? reason.message : 'Unable to read synchronization status.'); }
  }
  async function sync() {
    if (!online) { setMessage('You are offline. Changes remain queued on this device.'); return; }
    setBusy(true); setMessage('');
    try {
      const value = await schoolSyncApi.run();
      const current = await schoolSyncApi.status();
      setStatus({ ...current, failureReason: value.failureReason });
      onStatus(current);
      setMessage(value.message || value.syncState);
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : 'Synchronization failed. Local changes remain queued.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);
  const configured = Boolean(status?.cloudConfigured);
  const pending = status?.pendingCount ?? 0;
  const conflicts = status?.conflictCount ?? 0;
  const entries = status?.pendingRecords ?? [];
  return <section className="school-module-page school-sync-page">
    <header><h1>Cloud Synchronization</h1><p>Keep this school workspace synchronized with its configured PostgreSQL cloud database.</p></header>
    <div className="school-metric-grid">
      <article><strong>{pending}</strong><span>Pending changes</span></article>
      <article><strong>{status?.syncedCount ?? 0}</strong><span>Synced records</span></article>
      <article><strong>{conflicts}</strong><span>Conflicts</span></article>
      <article><strong>{status?.lastSyncedAt ? new Date(status.lastSyncedAt).toLocaleString() : 'Never'}</strong><span>Last successful sync</span></article>
    </div>
    <div className="school-module-panel">
      <h2>{configured ? <Cloud /> : <CloudOff />} Cloud database</h2>
      <p>{!configured ? 'Configure a customer-owned database in Settings before synchronization can run.' : online ? 'The device is online and automatic synchronization is enabled.' : 'The device is offline. New changes will remain in the durable local queue.'}</p>
      <div className="school-sync-state">{conflicts ? <TriangleAlert /> : <CheckCircle2 />}<strong>{status?.syncState ?? 'Checking…'}</strong><span>{pending ? `${pending} change(s) awaiting upload.` : 'Local changes are up to date.'}</span></div>
      <div className="school-config-actions">
        <button className="school-primary-button" disabled={busy || !online || !configured} onClick={() => void sync()}><RefreshCw className={busy ? 'school-sync-spin' : ''} />{busy ? 'Synchronizing…' : 'Sync Now'}</button>
        <button className="school-outline-button" disabled={busy} onClick={() => void refresh()}><Database />Refresh Status</button>
      </div>
      {message && <p className="school-config-success" role="status">{message}</p>}
      {status?.failureReason && <p role="alert">Failure type: {status.failureReason}. The local queue is retained for a safe retry.</p>}
    </div>
    <div className="school-module-panel">
      <h2>Pending records and conflicts</h2>
      {!entries.length && <p>No queued school records or conflicts.</p>}
      {!!entries.length && <div className="school-sync-table-wrap"><table className="school-sync-table">
        <thead><tr><th>Record type</th><th>Record</th><th>Operation</th><th>Status</th><th>Reason and recovery</th></tr></thead>
        <tbody>{entries.map(entry => <tr key={entry.id}>
          <td>{entry.entityType.replace(/^school_/, '').replaceAll('_', ' ')}</td>
          <td>{entry.recordKey}</td><td>{entry.operation}</td>
          <td>{entry.conflictStatus !== 'NONE' ? 'Conflict' : entry.status}</td>
          <td>{entry.reason || 'Awaiting upload'}{entry.conflictStatus === 'REMOTE_NEWER' && <p>Review the local record in School Settings and the corresponding cloud record. Resolve the differing edit before retrying. This page will not discard either version.</p>}</td>
        </tr>)}</tbody>
      </table></div>}
      {entries.length === 100 && <p>Showing the first 100 records. The totals above include all records.</p>}
    </div>
    <div className="school-module-panel"><h2>Automatic synchronization</h2><p>Runs when the application starts, when connectivity returns, after local changes are queued, and periodically while the application remains online. Idempotency keys prevent duplicate uploads.</p></div>
  </section>;
}
