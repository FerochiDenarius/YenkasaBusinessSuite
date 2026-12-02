import { useEffect, useState } from 'react';
import { Check, Pencil, Save, Trash2 } from 'lucide-react';
import type { AuthSession, OwnerSession } from '@yenkasa/contracts';
import { schoolRecordsApi, schoolSetupApi, academicYearsApi, ownerApi, type SchoolRecord } from '../../renderer/api';
import { schoolLevels } from './schoolLocations';

type Props = { step: 3 | 4 | 5 | 6; session?: AuthSession | null; ownerRequired?: boolean; onOwnerCreated?: (session: OwnerSession) => void; onSaved: () => void; onEdit: (step: number) => void; onComplete: () => void };
const resourceByStep = { 3: 'classes', 4: 'subjects', 5: 'grading' } as const;
const blank = (step: number): Record<string, unknown> => step === 3
  ? { name: '', educationalLevel: 'PRIMARY', capacity: 40, streams: '' }
  : step === 4 ? { name: '', code: '', educationalLevels: ['PRIMARY'], classes: '' }
    : { assessments: [{ name: 'Continuous Assessment', weight: 30 }, { name: 'Examination', weight: 70 }], passMark: 50, gradeBoundaries: [{ grade: 'A', description: 'Excellent', minimum: 80, maximum: 100 }, { grade: 'B', description: 'Good', minimum: 60, maximum: 79 }, { grade: 'C', description: 'Pass', minimum: 50, maximum: 59 }, { grade: 'F', description: 'Fail', minimum: 0, maximum: 49 }] };

const normalizeDraft = (step: number, value: Record<string, unknown> = {}): Record<string, unknown> => {
  const defaults = blank(step);
  const merged = { ...defaults, ...value };
  if (step === 5) {
    merged.assessments = Array.isArray(value.assessments) ? value.assessments : defaults.assessments;
    merged.gradeBoundaries = Array.isArray(value.gradeBoundaries) ? value.gradeBoundaries : defaults.gradeBoundaries;
  }
  return merged;
};
export function SchoolConfigurationStep({ step, session, ownerRequired = true, onOwnerCreated, onSaved, onEdit, onComplete }: Props) {
  const resource = step < 6 ? resourceByStep[step as 3 | 4 | 5] : undefined;
  const [records, setRecords] = useState<SchoolRecord[]>([]);
  const [draft, setDraft] = useState<Record<string, unknown>>(() => normalizeDraft(step));
  const [editing, setEditing] = useState<SchoolRecord | null>(null);
  const [summary, setSummary] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [levels, setLevels] = useState<string[]>(['PRIMARY']);
  const [ownerForm, setOwnerForm] = useState({ fullName: '', phone: '', email: '', username: '', password: '', confirmPassword: '' });
  const [ownerRecoveryCodes, setOwnerRecoveryCodes] = useState<string[]>([]);
  const [ownerReady, setOwnerReady] = useState(ownerRequired || Boolean(sessionStorage.getItem('yenkasa-owner-session')));
  const assessments = Array.isArray(draft.assessments) ? draft.assessments as Array<{ name: string; weight: number }> : [];
  const gradeBoundaries = Array.isArray(draft.gradeBoundaries) ? draft.gradeBoundaries as Array<Record<string, unknown>> : [];

  const load = async () => {
    setLoading(true); setError('');
    try {
      if (resource) setRecords(await schoolRecordsApi.list(resource, session ?? undefined));
      else {
        const [setup, years, classes, subjects, grading] = await Promise.all([
          schoolSetupApi.get(session ?? undefined), academicYearsApi.list(session ?? undefined),
          schoolRecordsApi.list('classes', session ?? undefined), schoolRecordsApi.list('subjects', session ?? undefined), schoolRecordsApi.list('grading', session ?? undefined),
        ]);
        setSummary({ profile: setup.profile, academicYears: years.academicYears, classes, subjects, grading });
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load saved school configuration.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [step, session]);

  const update = (key: string, value: unknown) => setDraft((current) => ({ ...current, [key]: value }));
  const save = async () => {
    if (!resource) return;
    setBusy(true); setError(''); setMessage('');
    try {
      let data = { ...draft };
      if (step === 3) data.streams = String(data.streams ?? '').split(',').map((v) => v.trim()).filter(Boolean);
      if (step === 4) data = { ...data, educationalLevels: levels, classes: String(data.classes ?? '').split(',').map((v) => v.trim()).filter(Boolean) };
      const recordKey = resource === 'grading' ? 'default' : undefined;
      const result = editing
        ? await schoolRecordsApi.update(resource, editing.id, { recordKey: editing.recordKey, data }, session ?? undefined)
        : await schoolRecordsApi.create(resource, { recordKey, data }, session ?? undefined);
      setMessage('Saved locally to SQLite. It is queued for cloud synchronization.');
      setRecords((current) => editing ? current.map((item) => item.id === result.record.id ? result.record : item) : [result.record, ...current]);
      setEditing(null); setDraft(blank(step)); setLevels(['PRIMARY']); onSaved();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save this configuration.'); }
    finally { setBusy(false); }
  };
  const edit = (record: SchoolRecord) => {
    setEditing(record); setDraft(normalizeDraft(step, record.data));
    if (step === 4) setLevels(Array.isArray(record.data.educationalLevels) ? record.data.educationalLevels as string[] : []);
    setMessage(''); setError('');
  };
  const deactivate = async (record: SchoolRecord) => {
    if (!resource) return;
    setError(''); setMessage('');
    try { await schoolRecordsApi.deactivate(resource, record.id, session ?? undefined); setRecords((current) => current.filter((item) => item.id !== record.id)); setMessage('Deactivated. The record remains available for historical references.'); onSaved(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to deactivate this record.'); }
  };
  const finish = async () => {
    setBusy(true); setError('');
    try { await schoolSetupApi.complete(session ?? undefined); onComplete(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Setup is not ready to complete.'); }
    finally { setBusy(false); }
  };
  const createOwner = async () => {
    setError(''); setMessage('');
    if (!ownerForm.fullName.trim() || !ownerForm.phone.trim() || !/^\S+@\S+\.\S+$/.test(ownerForm.email) || !ownerForm.username.trim() || ownerForm.password.length < 8) { setError('Enter the administrator name, phone, valid email, username and a password of at least 8 characters.'); return; }
    if (ownerForm.password !== ownerForm.confirmPassword) { setError('The password confirmation does not match.'); return; }
    setBusy(true);
    try {
      await ownerApi.save({ fullName: ownerForm.fullName.trim(), role: 'School Owner', phone: ownerForm.phone.trim(), email: ownerForm.email.trim(), identificationType: '', idNumber: '', dateOfBirth: '', gender: '', photoRef: '' });
      const security = await ownerApi.saveSecurity({ username: ownerForm.username.trim(), email: ownerForm.email.trim(), password: ownerForm.password, twoFactorEnabled: false, emailNotifications: true, smsNotifications: false, recoveryPhone: ownerForm.phone.trim(), recoveryEmail: ownerForm.email.trim() });
      if (!security.ownerSession) throw new Error('The administrator account was saved, but the secure session was not returned. Sign in to continue.');
      sessionStorage.setItem('yenkasa-owner-session', security.ownerSession.token);
      sessionStorage.setItem('yenkasa-owner-session-data', JSON.stringify(security.ownerSession));
      window.dispatchEvent(new Event('yenkasa-owner-session-changed'));
      setOwnerRecoveryCodes(security.recoveryCodes ?? []);
      setOwnerReady(true); setMessage(security.recoveryCodes?.length ? 'School Owner account created. Save the recovery codes below; they are shown only once.' : 'School Owner account created and authenticated.'); onOwnerCreated?.(security.ownerSession);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create the School Owner account.'); }
    finally { setBusy(false); }
  };

  if (loading) return <div className="school-setup-loading">Loading saved configuration…</div>;
  if (step === 6) {
    const profile = summary.profile as { schoolName?: string; schoolType?: string; schoolLevels?: string[]; address?: string } | null;
    const years = (summary.academicYears ?? []) as Array<{ name: string; isActive: boolean; periods: Array<{ name: string; isCurrent: boolean }> }>;
    const counts = (key: string) => (summary[key] as SchoolRecord[] | undefined)?.length ?? 0;
    return <section className="school-setup-card school-config-card"><div className="school-card-heading"><div className="school-card-icon"><Check size={23} /></div><div><h2>Review School Setup</h2><p>Confirm the saved configuration before opening the School Dashboard.</p></div></div>
      <div className="school-review-list">
        <Review title="School Profile" value={profile ? `${profile.schoolName} · ${profile.schoolType} · ${(profile.schoolLevels ?? []).join(', ')}` : 'Missing'} onEdit={() => onEdit(1)} />
        <Review title="Academic Year & Terms" value={years.map((year) => `${year.name}${year.isActive ? ' (active)' : ''}: ${year.periods.map((period) => `${period.name}${period.isCurrent ? ' (current)' : ''}`).join(', ')}`).join(' · ') || 'Missing'} onEdit={() => onEdit(2)} />
        <Review title="Classes & Streams" value={`${counts('classes')} configured`} onEdit={() => onEdit(3)} />
        <Review title="Subjects" value={`${counts('subjects')} configured`} onEdit={() => onEdit(4)} />
        <Review title="Grading & Assessments" value={counts('grading') ? 'Assessment weights and grade boundaries saved' : 'Missing'} onEdit={() => onEdit(5)} />
      </div>
      {!ownerReady && <section className="school-owner-bootstrap"><h3>Create School Owner Login</h3><p>Set up the first administrator account before opening operational records.</p><div className="school-config-form"><Field label="Full Name" value={ownerForm.fullName} onChange={(v)=>setOwnerForm((x)=>({...x,fullName:v}))}/><Field label="Telephone" value={ownerForm.phone} onChange={(v)=>setOwnerForm((x)=>({...x,phone:v}))}/><Field label="Email" type="email" value={ownerForm.email} onChange={(v)=>setOwnerForm((x)=>({...x,email:v}))}/><Field label="Username" value={ownerForm.username} onChange={(v)=>setOwnerForm((x)=>({...x,username:v}))}/><Field label="Password (8+ characters)" type="password" value={ownerForm.password} onChange={(v)=>setOwnerForm((x)=>({...x,password:v}))}/><Field label="Confirm Password" type="password" value={ownerForm.confirmPassword} onChange={(v)=>setOwnerForm((x)=>({...x,confirmPassword:v}))}/></div><div className="school-config-actions"><button type="button" className="school-primary-button" disabled={busy} onClick={()=>void createOwner()}>{busy?'Creating account…':'Create School Owner Account'}</button></div></section>}
      {ownerRecoveryCodes.length > 0 && <section className="school-owner-bootstrap"><h3>Save Owner Recovery Codes</h3><p>These codes are displayed once. Store them securely; each code works once on this installation.</p><div className="recovery-codes">{ownerRecoveryCodes.map((code) => <code key={code}>{code}</code>)}</div><div className="school-config-actions"><button type="button" className="school-outline-button" onClick={() => { const url = URL.createObjectURL(new Blob([ownerRecoveryCodes.join('\n')], { type: 'text/plain;charset=utf-8' })); const link = document.createElement('a'); link.href = url; link.download = 'yenkasa-owner-recovery-codes.txt'; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }}>Save Recovery Codes</button><button type="button" className="school-outline-button" onClick={() => window.print()}>Print Codes</button></div></section>}
      <div className="school-config-actions"><button className="school-primary-button" type="button" disabled={busy || !ownerReady} onClick={() => void finish()}><Check size={16} />{busy ? 'Validating…' : 'Complete Setup'}</button></div>
      {message && <p role="status" className="school-config-success">{message}</p>}{error && <p role="alert" className="school-config-error">{error}</p>}
    </section>;
  }

  return <div className="school-setup-grid school-config-grid"><section className="school-setup-card school-config-card">
    <div className="school-card-heading"><div className="school-card-icon"><Save size={22} /></div><div><h2>{step === 3 ? 'Classes & Streams' : step === 4 ? 'Subjects' : 'Grading & Assessments'}</h2><p>{step === 3 ? 'Create classes for the levels selected in the school profile.' : step === 4 ? 'Create subjects and assign them to levels and classes.' : 'Set assessment weights, pass mark and grade boundaries.'}</p></div></div>
    {step === 3 && <div className="school-config-form"><Field label="Class Name" value={String(draft.name ?? '')} onChange={(v) => update('name', v)} /><label className="school-config-field"><span>Educational Level</span><select value={String(draft.educationalLevel)} onChange={(e) => update('educationalLevel', e.target.value)}>{schoolLevels.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><Field label="Streams (optional, comma separated)" value={String(draft.streams ?? '')} onChange={(v) => update('streams', v)} /><Field label="Class Capacity" type="number" value={String(draft.capacity ?? 40)} onChange={(v) => update('capacity', Number(v))} /></div>}
    {step === 4 && <div className="school-config-form"><Field label="Subject Name" value={String(draft.name ?? '')} onChange={(v) => update('name', v)} /><Field label="Subject Code" value={String(draft.code ?? '')} onChange={(v) => update('code', v)} /><fieldset className="school-config-levels"><legend>Educational Levels</legend>{schoolLevels.map(([id, name]) => <label key={id}><input type="checkbox" checked={levels.includes(id)} onChange={() => setLevels((current) => current.includes(id) ? current.filter((v) => v !== id) : [...current, id])} /> {name}</label>)}</fieldset><Field label="Assigned Classes (comma separated, optional)" value={String(draft.classes ?? '')} onChange={(v) => update('classes', v)} /></div>}
    {step === 5 && <div className="school-config-form"><h3>Assessment Weights (must total 100%)</h3>{assessments.map((item, index) => <div className="school-weight-row" key={index}><Field label="Assessment" value={item.name} onChange={(v) => update('assessments', assessments.map((a, i) => i === index ? { ...a, name: v } : a))} /><Field label="Weight %" type="number" value={String(item.weight)} onChange={(v) => update('assessments', assessments.map((a, i) => i === index ? { ...a, weight: Number(v) } : a))} /></div>)}<Field label="Pass Mark (%)" type="number" value={String(draft.passMark)} onChange={(v) => update('passMark', Number(v))} /><h3>Grade Boundaries</h3>{gradeBoundaries.map((item, index) => <div className="school-weight-row" key={index}><Field label="Grade" value={String(item.grade)} onChange={(v) => update('gradeBoundaries', gradeBoundaries.map((a, i) => i === index ? { ...a, grade: v } : a))} /><Field label="Minimum" type="number" value={String(item.minimum)} onChange={(v) => update('gradeBoundaries', gradeBoundaries.map((a, i) => i === index ? { ...a, minimum: Number(v) } : a))} /><Field label="Maximum" type="number" value={String(item.maximum)} onChange={(v) => update('gradeBoundaries', gradeBoundaries.map((a, i) => i === index ? { ...a, maximum: Number(v) } : a))} /></div>)}</div>}
    <div className="school-config-actions"><button className="school-primary-button" type="button" disabled={busy} onClick={() => void save()}><Save size={16} />{busy ? 'Saving…' : editing ? 'Save Changes' : `Add ${step === 3 ? 'Class' : step === 4 ? 'Subject' : 'Grading Configuration'}`}</button>{editing && <button type="button" className="school-outline-button" onClick={() => { setEditing(null); setDraft(blank(step)); }}>Cancel Edit</button>}</div>
    {message && <p role="status" className="school-config-success">{message}</p>}{error && <p role="alert" className="school-config-error">{error}</p>}
  </section>
  <section className="school-setup-card school-config-card"><div className="school-card-heading"><div><h2>Saved Configuration</h2><p>{records.length} active record{records.length === 1 ? '' : 's'}</p></div></div>
    {records.length ? <div className="school-config-records">{records.map((record) => <article key={record.id}><div><strong>{recordTitle(record)}</strong><small>{recordSubtitle(record)}</small></div><button type="button" title="Edit" aria-label={`Edit ${recordTitle(record)}`} onClick={() => edit(record)}><Pencil size={16} /></button><button type="button" title="Deactivate" aria-label={`Deactivate ${recordTitle(record)}`} onClick={() => void deactivate(record)}><Trash2 size={16} /></button></article>)}</div> : <p className="school-empty-row">Nothing saved yet.</p>}
  </section></div>;
}

function Field({ label, value, onChange, type = 'text' }: { label: string; value: string; onChange: (value: string) => void; type?: string }) { return <label className="school-config-field"><span>{label}</span><input type={type} value={value} onChange={(event) => onChange(event.target.value)} /></label>; }
function Review({ title, value, onEdit }: { title: string; value: string; onEdit: () => void }) { return <article><div><strong>{title}</strong><small>{value}</small></div><button type="button" className="school-outline-button" onClick={onEdit}><Pencil size={14} /> Edit</button></article>; }
function recordTitle(record: SchoolRecord) { const value = record.data.name ?? record.data.title ?? record.data.code; return typeof value === 'string' && value ? value : 'Grading configuration'; }
function recordSubtitle(record: SchoolRecord) { return record.resource === 'classes' ? `${record.data.educationalLevel} · capacity ${record.data.capacity}${Array.isArray(record.data.streams) && record.data.streams.length ? ` · streams ${record.data.streams.join(', ')}` : ''}` : record.resource === 'subjects' ? `${record.data.code} · ${(record.data.educationalLevels as string[] | undefined)?.join(', ')}` : `${(record.data.assessments as Array<{ name: string; weight: number }> | undefined)?.map((a) => `${a.name} ${a.weight}%`).join(' · ')}`; }
