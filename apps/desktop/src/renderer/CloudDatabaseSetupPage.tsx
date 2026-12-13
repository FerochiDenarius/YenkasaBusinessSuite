import { useEffect, useState } from 'react';
import { Cloud, Database, Eye, EyeOff, Save, TestTube2 } from 'lucide-react';
import { ProductLogo } from './ProductLogo';
import type { CloudDatabaseAssessment, CloudDatabaseInput } from './database-discovery-types';
import type { IndustryProfile } from './api';

const initialForm = {
  projectUrl: '', projectRef: '', databaseHost: '', databasePort: '5432', databaseName: '', databaseUser: '', databasePassword: '',
};
const labels: Record<CloudDatabaseAssessment['state'], string> = {
  connection_failed: 'Connection failed',
  database_not_found: 'Database not found',
  database_not_initialized: 'Connection verified · Database exists but is not initialized',
  database_initialized: 'Connection verified · Database initialized',
  incompatible_database: 'Connection verified · Incompatible database',
  ready_for_association: 'Connection verified · Ready for workspace association',
};
const industryNames: Record<IndustryProfile, string> = {
  SCHOOL_MANAGEMENT: 'School Management', BUILDERS_STOCK_MANAGEMENT: 'Builders Stock',
  BLOCK_FACTORY_MANUFACTURING: 'Block Factory', BEVERAGE_WATER_MANUFACTURING: 'Beverage and Water Manufacturing',
};

export function CloudDatabaseSetupPage({ onSaved, onBack, industry }: {
  onSaved?: () => void; onWorkspaceSelected?: (industryId: IndustryProfile) => void | Promise<void>;
  onBack?: () => void; industry?: IndustryProfile;
}) {
  return <CloudDatabaseConnectionForm industry={industry} onSaved={onSaved} onBack={onBack} />;
}

export function LocalDatabaseNameForm({ initialName, workspaceId, onSaved, onBack, pending }: {
  initialName: string; workspaceId: string; onSaved: (name: string) => void; onBack: () => void; pending?: boolean;
}) {
  const [name, setName] = useState(initialName);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function rename() {
    setBusy(true);
    setError('');
    try {
      if (!window.desktopBridge) throw new Error('Local database management requires the desktop application.');
      const result = await window.desktopBridge.workspace.renameLocalDatabase({
        workspaceId, localDatabaseName: name, username, password,
      });
      onSaved(result.localDatabaseName);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to rename the local database.');
    } finally { setPassword(''); setBusy(false); }
  }
  return <form className="reference-card cloud-connection-card" onSubmit={(event) => { event.preventDefault(); void rename(); }}>
    <h3><Database size={21} /> Name the Local Database</h3>
    <p>Business Suite verifies a backup before switching database files. The workspace and its records stay in place.</p>
    <label>Local database name<input required value={name} placeholder="my_business.db" onChange={event => setName(event.target.value)} disabled={busy} /></label>
    {!pending && <>
      <label>Workspace owner username or email<input autoComplete="username" required value={username} onChange={event => setUsername(event.target.value)} disabled={busy} /></label>
      <label>Workspace owner password<input autoComplete="current-password" type="password" required value={password} onChange={event => setPassword(event.target.value)} disabled={busy} /></label>
    </>}
    <div className="cloud-setup-actions"><button className="outline" type="button" onClick={onBack} disabled={busy}>Cancel</button>
      <button className="primary-button" disabled={busy}>{busy ? 'Backing up and verifying…' : 'Save Local Database Name'}</button></div>
    {error && <p className="save-error" role="alert">{error}</p>}
  </form>;
}

export function CloudDatabaseConnectionForm({ onSaved, onBack, connectionId, industry, createWorkspace = false }: {
  onSaved?: () => void; onBack?: () => void; connectionId?: string; industry?: IndustryProfile; createWorkspace?: boolean;
}) {
  const [form, setForm] = useState(initialForm);
  const [workspace, setWorkspace] = useState<{ id: string; localDatabaseName: string } | null>(null);
  const [editingLocal, setEditingLocal] = useState(false);
  const [localName, setLocalName] = useState('');
  const [selectedIndustry, setSelectedIndustry] = useState<IndustryProfile | ''>(industry ?? '');
  const [includeCloud, setIncludeCloud] = useState(!createWorkspace);
  const [cloudNameEdited, setCloudNameEdited] = useState(false);
  const [passwordConfigured, setPasswordConfigured] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [assessment, setAssessment] = useState<CloudDatabaseAssessment>();
  const [busy, setBusy] = useState<'test' | 'create' | 'save' | ''>('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (createWorkspace) return;
    let mounted = true;
    const bridge = window.desktopBridge;
    if (!bridge) return;
    void Promise.all([bridge.cloud.getConfig(connectionId), connectionId ? Promise.resolve(null) : bridge.workspace.current()])
      .then(([saved, active]) => {
        if (!mounted) return;
        setForm({
          projectUrl: saved.projectUrl, projectRef: saved.projectRef, databaseHost: saved.databaseHost,
          databasePort: String(saved.databasePort), databaseName: saved.databaseName, databaseUser: saved.databaseUser, databasePassword: '',
        });
        setPasswordConfigured(saved.passwordConfigured);
        if (saved.credentialStored && !saved.passwordConfigured) setError('The saved password is retained, but the operating-system credential store could not unlock it. Unlock the credential store or enter the password again.');
        setWorkspace(active);
        setLocalName(saved.localDatabaseName);
      })
      .catch(() => { if (mounted) setError('Unable to load the database configuration.'); });
    return () => { mounted = false; };
  }, [connectionId, createWorkspace]);

  function update(field: keyof typeof form, value: string) {
    if (field === 'databaseName') setCloudNameEdited(true);
    setForm(current => ({ ...current, [field]: value }));
    setAssessment(undefined);
    setError('');
  }

  function cloudInput(): CloudDatabaseInput {
    if (!form.databaseHost.trim() || !form.databaseName.trim() || !form.databaseUser.trim() || (!form.databasePassword && !passwordConfigured)) {
      throw new Error('Enter the PostgreSQL host, cloud database name, user and password.');
    }
    const databasePort = Number(form.databasePort);
    if (!Number.isInteger(databasePort) || databasePort < 1 || databasePort > 65535) throw new Error('Enter a valid PostgreSQL port.');
    return { ...form, databasePort };
  }

  async function submit(operation: 'test' | 'create' | 'save') {
    setBusy(operation);
    setError('');
    setNotice('');
    try {
      const bridge = window.desktopBridge;
      if (!bridge) throw new Error('Database configuration requires the desktop application.');
      if (operation === 'test') {
        if (createWorkspace && !selectedIndustry) throw new Error('Choose the industry for this database.');
        setAssessment(await bridge.cloud.testConfig(cloudInput(), connectionId, createWorkspace && selectedIndustry ? selectedIndustry : undefined));
      } else if (operation === 'create' && createWorkspace) {
        if (!selectedIndustry || !localName.trim()) throw new Error('Choose the industry and enter a local database name.');
        const result = await bridge.workspace.createDatabase({ industryId: selectedIndustry, localDatabaseName: localName, cloud: includeCloud ? cloudInput() : undefined });
        if (!result.opened) {
          setNotice('Database created. Return to the industry launcher to continue.');
          setForm(current => ({ ...current, databasePassword: '' }));
        }
      } else if (operation === 'create') {
        setAssessment(await bridge.cloud.prepareDatabase(cloudInput()));
      } else {
        if (!assessment?.available) throw new Error('Test the PostgreSQL connection successfully before saving.');
        const result = await bridge.cloud.saveConfig(cloudInput(), connectionId);
        setNotice('Cloud configuration saved.');
        setForm(current => ({ ...current, databasePassword: '' }));
        setPasswordConfigured(true);
        if (result.backendReady === false) {
          setNotice('Connection details are securely saved. The backend could not restart. Retry Save and Continue, or reopen the app; you do not need to re-enter the details.');
          return;
        }
        onSaved?.();
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The database operation failed.');
    } finally { setBusy(''); }
  }

  const canInitialize = !assessment || assessment.state === 'database_not_found' || assessment.state === 'database_not_initialized';
  if (editingLocal && workspace) return <LocalDatabaseNameForm workspaceId={workspace.id} initialName={localName}
    onBack={() => setEditingLocal(false)} onSaved={name => { setLocalName(name); setEditingLocal(false); setNotice('Local database name saved.'); }} />;

  return <div className="cloud-setup-page">
    <ProductLogo className="cloud-setup-product-logo" />
    {onBack && <button className="industry-stage-back" type="button" onClick={onBack} disabled={Boolean(busy)}>‹ Back to Industry Welcome</button>}
    <section className="setup-title"><div className="setup-title-icon"><Database size={31} /></div>
      <div><h2>{createWorkspace ? 'Create Database' : connectionId ? 'Edit Saved Connection' : 'Database Configuration'}</h2>
        <p>Choose where this organization stores its records.</p></div></section>
    <div className="cloud-setup-grid">
      <section className="reference-card cloud-connection-card">
        <h3><Database size={21} /> Local SQLite</h3>
        {createWorkspace && !industry && <label>Industry<select value={selectedIndustry} disabled={Boolean(busy)}
          onChange={event => { setSelectedIndustry(event.target.value as IndustryProfile); setAssessment(undefined); }}>
          <option value="">Select industry</option>{Object.entries(industryNames).map(([key, name]) => <option value={key} key={key}>{name}</option>)}
        </select></label>}
        {createWorkspace ? <>
          <label>Local database name<input value={localName} placeholder="my_business.db" disabled={Boolean(busy)} required
            onChange={event => {
              setLocalName(event.target.value);
              if (!cloudNameEdited) {
                setForm(current => ({ ...current, databaseName: event.target.value.replace(/\.(db|sqlite3?)$/i, '') }));
                setAssessment(undefined);
              }
            }} /></label>
          <label><span><input type="checkbox" checked={includeCloud} disabled={Boolean(busy)}
            onChange={event => setIncludeCloud(event.target.checked)} /> Also configure a cloud database</span></label>
        </> : <>
          <label>Local database name<input value={localName} readOnly placeholder="No local database selected" /></label>
          {workspace && <button className="outline" type="button" disabled={Boolean(busy)} onClick={() => setEditingLocal(true)}>Change Local Database Name</button>}
        </>}
        {createWorkspace && <button className="primary-button" type="button" disabled={Boolean(busy)} onClick={() => void submit('create')}>
          <Database size={16} />{busy === 'create' ? 'Preparing…' : 'Create Database'}
        </button>}
        {notice && <p className="save-status" role="status">{notice}</p>}
        {error && <p className="save-error" role="alert">{error}</p>}
      </section>
      {includeCloud && <section className="reference-card cloud-connection-card">
        <h3><Cloud size={21} /> Cloud PostgreSQL</h3>
        <fieldset disabled={Boolean(busy)} style={{ display: 'contents' }}>
          <label>Supabase Project URL (optional)<input data-testid="cloud-project-url" value={form.projectUrl} onChange={event => update('projectUrl', event.target.value)} placeholder="https://your-project.supabase.co" /></label>
          <label>Supabase Project Reference<input data-testid="cloud-project-ref" value={form.projectRef} onChange={event => update('projectRef', event.target.value)} /></label>
          <div className="cloud-field-grid">
            <label>Database Host<input data-testid="cloud-database-host" value={form.databaseHost} onChange={event => update('databaseHost', event.target.value)} /></label>
            <label>Port<input data-testid="cloud-database-port" type="number" min={1} max={65535} value={form.databasePort} onChange={event => update('databasePort', event.target.value)} /></label>
            <label>Cloud database name<input data-testid="cloud-database-name" value={form.databaseName} onChange={event => update('databaseName', event.target.value)} placeholder="my_business" /></label>
            <label>Database User<input data-testid="cloud-database-user" value={form.databaseUser} onChange={event => update('databaseUser', event.target.value)} /></label>
          </div>
          <label>Database Password<div className="cloud-password-field">
            <input data-testid="cloud-password" type={showPassword ? 'text' : 'password'} value={form.databasePassword} onChange={event => update('databasePassword', event.target.value)} placeholder={passwordConfigured ? 'Saved securely' : 'Enter password'} />
            <button type="button" aria-label={showPassword ? 'Hide database password' : 'Show database password'} onClick={() => setShowPassword(current => !current)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
          </div></label>
          <p className="cloud-connection-note">Test Connection is read-only. Create Database can initialize an empty PostgreSQL database. If your provider blocks creation, create one there first.</p>
          <div className="cloud-test-row">
            <button className="outline" type="button" data-testid="cloud-test" onClick={() => void submit('test')}><TestTube2 size={16} />{busy === 'test' ? 'Testing…' : 'Test Connection'}</button>
            <span className="cloud-test-status" role="status">{assessment ? labels[assessment.state] : 'Not tested yet'}</span>
          </div>
          {assessment?.message && <p role="status">{assessment.message}</p>}
          {assessment?.available && !assessment.compatible && !createWorkspace && !connectionId && <p role="status">You can save these connection details and continue locally. Cloud synchronization stays disabled until the database is compatible and belongs to this workspace.</p>}
          {!createWorkspace && <div className="cloud-setup-actions">
            {!connectionId && <button className="outline" type="button" disabled={!canInitialize} onClick={() => void submit('create')}>{busy === 'create' ? 'Preparing…' : 'Create Database'}</button>}
            <button className="primary-button" type="button" data-testid="cloud-save" disabled={!assessment?.available || Boolean(connectionId && !assessment.compatible)} onClick={() => void submit('save')}><Save size={16} />{busy === 'save' ? 'Saving…' : 'Save and Continue'}</button>
          </div>}
        </fieldset>
      </section>}
    </div>
  </div>;
}
