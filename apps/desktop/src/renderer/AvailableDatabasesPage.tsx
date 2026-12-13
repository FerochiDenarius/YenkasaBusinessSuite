import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Blocks, Building2, Check, Cloud, Database, Factory, GraduationCap, RefreshCw } from 'lucide-react';
import { CloudDatabaseConnectionForm, LocalDatabaseNameForm } from './CloudDatabaseSetupPage';
import type { IndustryProfile } from './api';
import type { DiscoveredWorkspace } from './database-discovery-types';

const industryNames: Record<IndustryProfile, string> = {
  SCHOOL_MANAGEMENT: 'School Management',
  BUILDERS_STOCK_MANAGEMENT: 'Builders Stock',
  BLOCK_FACTORY_MANUFACTURING: 'Block Factory',
  BEVERAGE_WATER_MANUFACTURING: 'Drinks & Water',
};
const industryIcons: Record<IndustryProfile, typeof GraduationCap> = {
  SCHOOL_MANAGEMENT: GraduationCap,
  BUILDERS_STOCK_MANAGEMENT: Blocks,
  BLOCK_FACTORY_MANUFACTURING: Factory,
  BEVERAGE_WATER_MANUFACTURING: Building2,
};

function createdLabel(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function statusLabel(row: DiscoveredWorkspace): string {
  if (row.status === 'setup_pending') return 'Ready for Organization Setup';
  if (row.status === 'legacy_migration_required') return 'Local Schema Upgrade Required';
  if (row.status === 'local_and_cloud') return 'Local & Cloud';
  if (row.status === 'local_only') return 'Local Only';
  if (row.status === 'cloud_only') return 'Cloud Only';
  if (row.status === 'cloud_unavailable') return 'Cloud Unavailable';
  if (row.status === 'identity_mismatch') return 'Identity Mismatch';
  return row.compatibility === 'incompatible' ? 'Incompatible' : 'Needs Review';
}

export function AvailableDatabasesPage({
  onConfigureNew,
  onSelected,
  onBack,
  industryFilter,
}: {
  onConfigureNew?: () => void;
  onSelected: (industryId: IndustryProfile) => void | Promise<void>;
  onBack?: () => void;
  industryFilter?: IndustryProfile;
}) {
  const [create, setCreate] = useState(false);
  const [rename, setRename] = useState<DiscoveredWorkspace | null>(null);
  const [repair, setRepair] = useState<string | null>(null);
  const [rows, setRows] = useState<DiscoveredWorkspace[]>([]);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [using, setUsing] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const found = await window.desktopBridge?.workspace.discoverDatabases();
      if (!found) throw new Error('Database discovery is available in the desktop application.');
      const visible = industryFilter ? found.filter(row => row.industryId === industryFilter) : found;
      setRows(visible);
      setSelected((current) => visible.some((row) => row.id === current && row.selectable) ? current : visible.find((row) => row.selectable)?.id ?? '');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to discover saved workspaces.');
    } finally {
      setLoading(false);
    }
  }, [industryFilter]);

  useEffect(() => { void refresh(); }, [refresh]);

  const useSelected = async () => {
    const row = rows.find((item) => item.id === selected);
    if (!row?.selectable || !row.industryIdForSelection) return;
    setUsing(true);
    setError('');
    try {
      const opened = await window.desktopBridge?.workspace.useDiscovered(row.id);
      if (opened === undefined) throw new Error('Workspace service is unavailable.');
      if (opened === false) await onSelected(row.industryIdForSelection);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to open the selected workspace.');
    } finally {
      setUsing(false);
    }
  };

  const repairable = (row: DiscoveredWorkspace) => row.id.startsWith('cloud:') && row.status !== 'identity_mismatch';
  const selectedRow = rows.find(row => row.id === selected);
  if (create) return <CloudDatabaseConnectionForm industry={industryFilter} createWorkspace onBack={() => { setCreate(false); void refresh(); }} />;
  if (rename?.registeredWorkspaceId) return <LocalDatabaseNameForm workspaceId={rename.registeredWorkspaceId}
    initialName={rename.localDatabaseName ?? ''} pending={rename.status === 'setup_pending'}
    onBack={() => setRename(null)} onSaved={() => { setRename(null); void refresh(); }} />;
  if (repair) return <CloudDatabaseConnectionForm connectionId={repair} onBack={() => setRepair(null)} onSaved={() => { setRepair(null); void refresh(); }} />;
  return <section className="available-databases-page" aria-labelledby="available-databases-title">
    {onBack && <button className="industry-stage-back" type="button" onClick={onBack}>‹ &nbsp; Back</button>}
    <header className="available-databases-heading">
      <span><Database size={32} /></span>
      <div><h1 id="available-databases-title">Available Databases</h1><p>Select an existing organization to use as your workspace.</p></div>
    </header>

    {error && <div className="available-db-message error" role="alert"><AlertCircle size={18} />{error}</div>}
    <div className="available-db-table-wrap">
      <table className="available-db-table">
        <thead><tr><th scope="col">Organization</th><th scope="col">Local Database</th><th scope="col">Cloud Database</th><th scope="col">Industry</th><th scope="col">Created</th><th scope="col">Status</th></tr></thead>
        <tbody>
          {loading && <tr><td colSpan={6} className="available-db-empty">Checking saved local workspaces and configured cloud databases…</td></tr>}
          {!loading && rows.length === 0 && <tr><td colSpan={6} className="available-db-empty">No compatible organization databases were found on this device.</td></tr>}
          {!loading && rows.map((row) => {
            const industry = row.industryId ? industryNames[row.industryId] : 'Unknown industry';
            const Icon = row.industryId ? industryIcons[row.industryId] : Database;
            return <tr key={row.id} className={`${selected === row.id ? 'selected' : ''} ${row.selectable ? 'selectable' : ''}`} onClick={() => (row.selectable || repairable(row)) && setSelected(row.id)}>
              <td><div className="available-db-org"><input aria-label={`Select ${row.organizationName ?? row.databaseName ?? 'organization'}`} type="radio" checked={selected === row.id} disabled={!row.selectable && !repairable(row)} onChange={() => setSelected(row.id)} /><span className={`available-db-industry-icon ${row.industryId?.toLowerCase() ?? ''}`}><Icon size={25} /></span><span><strong>{row.organizationName ?? (row.status === 'setup_pending' ? 'New organization' : row.status === 'cloud_unavailable' ? 'Saved cloud workspace' : 'Organization name unavailable')}</strong><small>{row.organizationId ?? 'Organization ID unavailable'}</small></span></div></td>
              <td style={{ overflowWrap: 'anywhere', maxWidth: 210 }}>{row.localDatabaseName ?? (row.localAvailable ? row.databaseName : null) ?? '—'}</td>
              <td style={{ overflowWrap: 'anywhere', maxWidth: 210 }}>{row.cloudDatabaseName ?? (!row.localAvailable ? row.databaseName : null) ?? '—'}</td>
              <td><span className={`available-db-industry-pill ${row.industryId?.toLowerCase() ?? ''}`}>{industry}</span></td>
              <td>{createdLabel(row.createdAt)}</td>
              <td><span className={`available-db-status ${row.status}`}>
                {row.status === 'local_and_cloud' ? <Check size={14} /> : <Cloud size={14} />}{statusLabel(row)}
              </span>{row.details && <small className="available-db-detail">{row.status === 'cloud_only' ? 'Recovery is not available for this cloud workspace yet.' : row.details.replaceAll('_', ' ')}</small>}</td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>
    <footer className="available-db-actions">
      <button className="available-db-button outline" type="button" disabled={loading} onClick={() => void refresh()}><RefreshCw size={19} />Refresh</button>
      <div>
        {selectedRow && repairable(selectedRow) && <button className="available-db-button outline" type="button" onClick={() => setRepair(selected)}>Edit Connection</button>}
        {selectedRow?.registeredWorkspaceId && selectedRow.localAvailable && selectedRow.status !== 'identity_mismatch' &&
          <button className="available-db-button outline" type="button" onClick={() => setRename(selectedRow)}>Change Local Name</button>}
        {onConfigureNew && <button className="available-db-button outline" type="button" onClick={onConfigureNew}>Configure Database</button>}
        <button className="available-db-button outline" type="button" onClick={() => setCreate(true)}>Create Database</button>
        <button className="available-db-button primary" type="button" disabled={!selectedRow?.selectable || using || loading} onClick={() => void useSelected()}>{using ? 'Opening…' : 'Use Selected Database'}<span>→</span></button>
      </div>
    </footer>
  </section>;
}
