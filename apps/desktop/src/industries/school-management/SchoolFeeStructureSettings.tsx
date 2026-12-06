import { useEffect, useState, type FormEvent } from 'react';
import { schoolFeesApi, type SchoolFeePeriods, type SchoolRecord } from '../../renderer/api';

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
  const [rows, setRows] = useState<SchoolRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    Promise.all([schoolFeesApi.periods(), schoolFeesApi.assignmentTargets()]).then(([p, targets]) => {
      if (!active) return;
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
    <button className="primary-button" type="submit" disabled={busy || !selectedClass?.studentCount}>{busy ? 'Assigning…' : 'Save & Assign Fees'}</button></fieldset>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
  </form><section className="school-settings-card"><h3>Existing student fee assignments</h3><p>Current period, selected class. These are individual billed obligations, not reusable fee templates.</p>
    {rows.filter(r => r.active !== false && (!className || r.data.className === className)).map(r => <div key={r.id} className="school-settings-field"><strong>{String(r.data.feeName || '')} — {String(r.data.studentNumber || '')}</strong><span>{String(r.data.className || '')} · GH₵{Number(r.data.amount || 0).toFixed(2)}</span></div>)}
  </section></div>;
}
