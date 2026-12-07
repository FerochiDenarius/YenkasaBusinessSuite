import { useEffect, useState, type FormEvent } from 'react';
import { schoolFeesApi, schoolRecordsApi, type SchoolFeePeriods, type SchoolRecord } from '../../renderer/api';

const paymentTypes = ['Tuition Fees', 'Admission Fees', 'Prospectus', 'Books Fees', 'Examination Fees', 'Graduation Fees', 'Uniform Fees', 'PTA Dues'];
export function SchoolFeeStructureSettings() {
  const [periods, setPeriods] = useState<SchoolFeePeriods | null>(null);
  const [classes, setClasses] = useState<{name: string; studentCount: number}[]>([]);
  const [year, setYear] = useState('');
  const [term, setTerm] = useState('');
  const [className, setClassName] = useState('');
  const [name, setName] = useState(paymentTypes[0]);
  const [custom, setCustom] = useState('');
  const [amount, setAmount] = useState('');
  const [templates, setTemplates] = useState<SchoolRecord[]>([]);
  const [ready, setReady] = useState(false);
  const [frequency, setFrequency] = useState('TERM');
  const [rows, setRows] = useState<SchoolRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    Promise.all([schoolFeesApi.periods(), schoolFeesApi.assignmentTargets(), schoolRecordsApi.list('school-settings')]).then(([p, targets, settings]) => {
      if (!active) return;
      setTemplates(settings.filter(r => r.data.settingsType === 'FEE_STRUCTURE')); setReady(true);
      setPeriods(p); setClasses(targets.classes); setYear(p.activeAcademicYearId); setTerm(p.activeTermId);
    }).catch(e => { if (active) setError(String(e.message || e)); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    setRows([]);
    if (year && term) schoolFeesApi.assignments(year, term).then(r => { if (active) setRows(r.assignments); }).catch(e => { if (active) setError(String(e.message || e)); });
    return () => { active = false; };
  }, [year, term]);
  const selectedClass = classes.find(c => c.name === className);
  const templateKey = 'FEE_STRUCTURE:' + JSON.stringify([year, term, className.trim().toLowerCase()]);
  const template = templates.find(r => r.recordKey === templateKey);
  const items = (Array.isArray(template?.data.items) ? template.data.items : []) as {description: string; amountPesewas: number; frequency: string}[];
  async function saveTemplate() {
    if (busy || !ready) return;
    const description = (name === 'Custom' ? custom : name).trim();
    const pesewas = Math.round(Number(amount) * 100);
    if (!year || !term || !selectedClass || !description || !/^\d+(\.\d{1,2})?$/.test(amount) || !Number.isSafeInteger(pesewas) || pesewas <= 0) { setError('Choose a period, class, payment type and valid amount.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      const data = {settingsType: 'FEE_STRUCTURE', academicYearId: year, termId: term, className, items: [...items.filter(i => i.description.toLowerCase() !== description.toLowerCase()), {description, amountPesewas: pesewas, frequency}]};
      const result = template ? await schoolRecordsApi.update('school-settings', template.id, {recordKey: templateKey, data}) : await schoolRecordsApi.create('school-settings', {recordKey: templateKey, data});
      setTemplates(old => [...old.filter(r => r.id !== result.record.id), result.record]);
      setMessage('Fee template saved. No student balances changed.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save template.'); }
    finally { setBusy(false); }
  }
  async function applyTemplate() {
    if (busy || !template || !selectedClass?.studentCount) return;
    if (!window.confirm('Apply all saved term fees to eligible students in ' + className + '? Existing assignments will be skipped. Admission and manual fees are excluded.')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await schoolFeesApi.applyTemplate(template.id);
      setMessage(result.created + ' fee assignments created; ' + result.skipped + ' existing assignments skipped.');
      setRows((await schoolFeesApi.assignments(year, term)).assignments);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to apply template.'); }
    finally { setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(''); setMessage('');
    const description = (name === 'Custom' ? custom : name).trim();
    const pesewas = Math.round(Number(amount) * 100);
    if (!year || !term || !selectedClass?.studentCount || !description || !/^\d+(\.\d{1,2})?$/.test(amount) || !Number.isSafeInteger(pesewas) || pesewas <= 0) { setError('Select a class and period, and enter a valid fee name and amount.'); return; }
    if (!window.confirm('Assign ' + description + ' (GH₵' + (pesewas / 100).toFixed(2) + ') to ' + selectedClass.studentCount + ' students in ' + className + '?')) return;
    setBusy(true);
    try {
      const result = await schoolFeesApi.createAssignment({ academic_year_id: year, term_id: term, class_name: className, description, amount_pesewas: pesewas, confirm_class_assignment: true });
      setRows(old => [...result.assignments, ...old]);
      setMessage(result.assignments.length + ' student fee obligations created. Payments will reduce these balances.');
      setAmount('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to assign fees.'); }
    finally { setBusy(false); }
  }
  return <div className="school-settings-grid"><form className="school-settings-card" onSubmit={save}>
    <h3>Configure and assign class fees</h3><p>Assign each payment type to the selected class and period. Only choose eligible classes for admission or graduation charges. Existing paid records are preserved.</p>
    <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}>
    <label className="school-settings-field">Academic year<select value={year} onChange={e => { setYear(e.target.value); setTerm(''); }}><option value="">Select year</option>{periods?.academicYears.map(y => <option key={y.id} value={y.id}>{y.name}</option>)}</select></label>
    <label className="school-settings-field">Term<select value={term} onChange={e => setTerm(e.target.value)}><option value="">Select term</option>{periods?.academicYears.find(y => y.id === year)?.periods.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
    <label className="school-settings-field">Class<select value={className} onChange={e => setClassName(e.target.value)}><option value="">Select class</option>{classes.map(c => <option key={c.name} value={c.name}>{c.name} ({c.studentCount} students)</option>)}</select></label>
    <label className="school-settings-field">Payment type<select value={name} onChange={e => setName(e.target.value)}>{[...paymentTypes,'Custom'].map(t => <option key={t}>{t}</option>)}</select></label>
    {name === 'Custom' && <label className="school-settings-field">Custom payment type<input value={custom} onChange={e => setCustom(e.target.value)} required /></label>}
    <label className="school-settings-field">Amount per student (GH₵)<input type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} required /></label>
    <label className="school-settings-field">Billing frequency<select value={frequency} onChange={e => setFrequency(e.target.value)}><option value="TERM">Every term</option><option value="ADMISSION_ONCE">Once on admission</option><option value="MANUAL">Manual assignment</option></select></label>
    <div className="school-settings-form-actions">
    <button type="button" className="school-settings-primary" disabled={busy || !ready || !selectedClass || !year || !term} onClick={() => void saveTemplate()}>Save Fee Template</button>
    <button type="button" className="school-settings-secondary" disabled={busy || !template || !selectedClass?.studentCount || !items.some(i => i.frequency === 'TERM')} onClick={() => void applyTemplate()}>Apply All Saved Term Fees</button>
    <button className="school-settings-secondary" type="submit" disabled={busy || !selectedClass?.studentCount}>{busy ? 'Assigning…' : 'Assign Fees to Existing Students'}</button></div></fieldset>
    {!ready && !error && <p role="status">Loading fee configuration…</p>}
    {ready && !selectedClass && <p className="school-settings-hint">Select a class and period to configure fees.</p>}
    {selectedClass && !selectedClass.studentCount && <p className="school-settings-hint">No eligible students in this class. You can save templates now and assign fees after enrolling students.</p>}
    {selectedClass && !!selectedClass.studentCount && !items.some(i => i.frequency === 'TERM') && <p className="school-settings-hint">Save a termly fee template before applying all saved term fees.</p>}
    {error && <div className="school-settings-alert error" role="alert">{error}</div>}{message && <div className="school-settings-alert success" role="status">{message}</div>}
  </form><section className="school-settings-card"><h3>Saved fee template</h3><p>Select an item to edit its amount and frequency. Saving does not bill students.</p>{!items.length && <div className="school-settings-empty">No saved fees for the selected class and period.</div>}{items.map(item => <div key={item.description} className="school-settings-field"><strong>{item.description} — GH₵{(item.amountPesewas / 100).toFixed(2)}</strong><span>{item.frequency}</span><button type="button" disabled={busy} onClick={() => {setName(paymentTypes.includes(item.description) ? item.description : 'Custom'); setCustom(item.description); setAmount((item.amountPesewas / 100).toFixed(2)); setFrequency(item.frequency);}}>Edit</button></div>)}<h3 style={{marginTop: 20}}>Existing student fee assignments</h3><p>Current period, selected class. These are individual billed obligations, not reusable fee templates.</p>
    {!rows.some(r => r.active !== false && (!className || r.data.className === className)) && <div className="school-settings-empty">No student fee assignments for this selection.</div>}
    {rows.filter(r => r.active !== false && (!className || r.data.className === className)).map(r => <div key={r.id} className="school-settings-field"><strong>{String(r.data.feeName || '')} — {String(r.data.studentNumber || '')}</strong><span>{String(r.data.className || '')} · GH₵{Number(r.data.amount || 0).toFixed(2)}</span></div>)}
  </section></div>;
}
