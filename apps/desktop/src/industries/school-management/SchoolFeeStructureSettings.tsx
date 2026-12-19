import { useEffect, useState, type FormEvent } from 'react';
import { schoolFeesApi, schoolRecordsApi, type SchoolFeePeriods, type SchoolFeeStudent, type SchoolRecord } from '../../renderer/api';

const paymentTypes = ['Tuition Fees', 'Admission Fees', 'Prospectus', 'Books Fees', 'Examination Fees', 'Graduation Fees', 'Uniform Fees', 'PTA Dues'];
export function SchoolFeeStructureSettings() {
  const [periods, setPeriods] = useState<SchoolFeePeriods | null>(null);
  const [classes, setClasses] = useState<{name: string; studentCount: number}[]>([]);
  const [year, setYear] = useState('');
  const [term, setTerm] = useState('');
  const [className, setClassName] = useState('');
  const [stream, setStream] = useState('');
  const [studentId, setStudentId] = useState('');
  const [students, setStudents] = useState<Array<Pick<SchoolFeeStudent, 'id' | 'studentNumber' | 'fullName' | 'className' | 'stream'>>>([]);
  const [name, setName] = useState(paymentTypes[0]);
  const [custom, setCustom] = useState('');
  const [amount, setAmount] = useState('');
  const [templates, setTemplates] = useState<SchoolRecord[]>([]);
  const [ready, setReady] = useState(false);
  const [frequency, setFrequency] = useState('TERM');
  const [rows, setRows] = useState<SchoolRecord[]>([]);
  const [tab, setTab] = useState('payments');
  const [editing, setEditing] = useState(false);
  const [copyClass, setCopyClass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    Promise.all([schoolFeesApi.periods(), schoolFeesApi.assignmentTargets(), schoolRecordsApi.list('school-settings')]).then(([p, targets, settings]) => {
      if (!active) return;
      setTemplates(settings.filter(r => r.data.settingsType === 'FEE_STRUCTURE')); setReady(true);
      setPeriods(p); setClasses(targets.classes); setStudents(targets.students); setYear(p.activeAcademicYearId); setTerm(p.activeTermId);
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
  const classStudents = students.filter(student => student.className === className);
  const streams = Array.from(new Set(classStudents.flatMap(student => student.stream ? [student.stream] : []))).sort();
  const eligibleStudents = classStudents.filter(student => (!stream || student.stream === stream) && (!studentId || student.id === studentId));
  const scope = [year, term, className.trim().toLowerCase()];
  if (stream || studentId) scope.push(stream.trim().toLowerCase(), studentId);
  const templateKey = 'FEE_STRUCTURE:' + JSON.stringify(scope);
  const template = templates.find(r => r.recordKey === templateKey);
  const items = (Array.isArray(template?.data.items) ? template.data.items : []) as {description: string; amountPesewas: number; frequency: string}[];
  async function saveTemplate() {
    if (busy || !ready) return;
    const description = (name === 'Custom' ? custom : name).trim();
    const pesewas = Math.round(Number(amount) * 100);
    if (!year || !term || !selectedClass || !description || !/^\d+(\.\d{1,2})?$/.test(amount) || !Number.isSafeInteger(pesewas) || pesewas <= 0) { setError('Choose a period, class, payment type and valid amount.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      const data = {settingsType: 'FEE_STRUCTURE', academicYearId: year, termId: term, className, stream, studentIds: studentId ? [studentId] : [], items: [...items.filter(i => i.description.toLowerCase() !== description.toLowerCase()), {description, amountPesewas: pesewas, frequency}]};
      const result = template ? await schoolRecordsApi.update('school-settings', template.id, {recordKey: templateKey, data}) : await schoolRecordsApi.create('school-settings', {recordKey: templateKey, data});
      setTemplates(old => [...old.filter(r => r.id !== result.record.id), result.record]);
      setEditing(false);
      setMessage('Fee template saved. Use Apply School Fees to Class to bill eligible students.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save template.'); }
    finally { setBusy(false); }
  }
  async function deleteFeeItem(description: string) {
    if (busy || !ready || !template || !validScope || items.length <= 1) return;
    const remaining = items.filter(item => item.description !== description);
    if (remaining.length !== items.length - 1) return;
    if (!window.confirm('Remove ' + description + ' from the selected fee template for ' + className +
      (stream ? ' / ' + stream : '') + (studentId ? ' (selected student)' : '') +
      '? Future applications of this template will omit this fee. Existing billed obligations, payments and receipts will remain unchanged.')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await schoolRecordsApi.update('school-settings', template.id, {
        recordKey: template.recordKey, data: {...template.data, items: remaining},
      });
      setTemplates(old => [...old.filter(r => r.id !== result.record.id), result.record]);
      setEditing(false);
      setMessage(description + ' removed from this fee template. Existing student obligations are unchanged.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to remove fee item.'); }
    finally { setBusy(false); }
  }
  async function applyTemplate() {
    if (busy || !template || !eligibleStudents.length) return;
    if (!window.confirm('Apply all saved school fees (including manual fees) to ' + eligibleStudents.length + ' eligible students in ' + className + '? Existing unpaid fees from this template and period will be updated. Fees with payments and historical obligations will be preserved.')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await schoolFeesApi.applyTemplate(template.id);
      setMessage(
        result.created + ' created; ' +
        result.updated + ' updated; ' +
        result.skipped + ' unchanged or historical; ' +
        result.protected + ' protected assignments.'
      );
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
  async function copyFees() {
    if (busy || !ready || stream || studentId || !copyClass || copyClass === className || !items.length) return;
    const key = 'FEE_STRUCTURE:' + JSON.stringify([year, term, copyClass.trim().toLowerCase()]);
    if (templates.some(r => r.recordKey === key)) { setError('The destination class already has a template. Edit it directly to avoid overwriting fees.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await schoolRecordsApi.create('school-settings', {recordKey: key, data: {settingsType:'FEE_STRUCTURE', academicYearId:year, termId:term, className:copyClass, items}});
      setTemplates(old => [...old, result.record]); setMessage('Fees copied to ' + copyClass + '. No students billed.'); setCopyClass('');
    } catch(e) { setError(e instanceof Error ? e.message : 'Unable to copy fees.'); }
    finally { setBusy(false); }
  }
  const classTitle = className.replace(/^J\s*([123])$/i, "JHS $1").toUpperCase();
  const totalPesewas = items.reduce((sum, item) => sum + item.amountPesewas, 0);
  const validScope = ready && !!year && !!term && !!selectedClass;
  const eligibleIds = new Set(eligibleStudents.flatMap(student => [student.id, student.studentNumber]));
  const filteredRows = rows.filter(row => row.active !== false && row.data.className === className &&
    ((!stream && !studentId) || eligibleIds.has(String(row.data.studentRecordId || row.data.studentNumber || ''))));
  const totals = filteredRows.reduce((sum, row) => ({
    billed: sum.billed + Number(row.data.billedPesewas ?? 0),
    paid: sum.paid + Number(row.data.ledgerPaidPesewas ?? 0),
    outstanding: sum.outstanding + Number(row.data.ledgerOutstandingPesewas ?? 0),
  }), { billed: 0, paid: 0, outstanding: 0 });
  const formatPesewas = (value: unknown) => typeof value === 'number'
    ? (value / 100).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '—';
  return <section className="school-settings-card fee-config">
    <style>{`
      .fee-config .fee-tabs,.fee-config .fee-actions {display:flex;flex-wrap:wrap;gap:12px;margin:16px 0}
      .fee-config .fee-filters {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;padding:16px 0;border-block:1px solid #dce1ea}
      .fee-config .fee-heading {display:flex;align-items:center;justify-content:space-between;gap:12px;margin:24px 0 12px}
      .fee-config .fee-heading {display:grid;grid-template-columns:1fr auto 1fr}
      .fee-config .fee-heading > div {grid-column:2;text-align:center}
      .fee-config .fee-heading > button {grid-column:3;justify-self:end}
      .fee-config .fee-heading h3 {margin:0;font-size:22px;font-weight:800}
      .fee-config .fee-total td {font-weight:800;background:rgba(15,118,110,.08);font-size:16px}
      @media(max-width:700px){.fee-config .fee-heading{display:flex;flex-direction:column}}
      .fee-config .fee-table {width:100%;border-collapse:collapse;text-align:left}
      .fee-config .fee-table th,.fee-config .fee-table td {padding:14px 10px;border-bottom:1px solid #dce1ea}
      .fee-config button {cursor:pointer;border:1px solid #cbd5e1;border-radius:8px;padding:10px 14px;background:transparent;color:inherit;font:inherit}
      .fee-config button.fee-primary {background:#0f766e;color:white;border-color:#0f766e}
      .fee-config button[aria-pressed=true] {background:#ede9fe;color:#6d28d9;border-color:#ede9fe}
      .fee-config button.fee-delete {margin-inline-start:8px;border-style:dashed}
      .fee-config button:disabled {opacity:.45;cursor:not-allowed}
      .fee-config .fee-editor {padding:16px;border:1px solid #dce1ea;border-radius:10px;margin:16px 0}
      .fee-config .fee-scroll {overflow-x:auto}
      .fee-config .fee-active {color:#15803d}
      @media(max-width:700px){.fee-config .fee-filters{grid-template-columns:1fr}}
    `}</style>
    <h3>Fee Structure &amp; Payment Types</h3><p>Configure school fees for a selected class.</p>
    <div className="fee-tabs">{[['payments','Payment Types'],['templates','Fee Templates'],['assignments','Student Assignments']].map(([id,label]) => <button key={id} type="button" aria-pressed={tab===id} disabled={busy} onClick={()=>{setTab(id);setEditing(false);}}>{label}</button>)}</div>
    <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}>
    <div className="fee-filters">
      <label className="school-settings-field">Academic year<select value={year} onChange={e=>{setYear(e.target.value);setTerm('');setEditing(false);setCopyClass('');}}><option value="">Select year</option>{periods?.academicYears.map(y=><option key={y.id} value={y.id}>{y.name}</option>)}</select></label>
      <label className="school-settings-field">Term<select value={term} onChange={e=>{setTerm(e.target.value);setEditing(false);setCopyClass('');}}><option value="">Select term</option>{periods?.academicYears.find(y=>y.id===year)?.periods.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label className="school-settings-field">Select class<select value={className} onChange={e=>{setClassName(e.target.value);setStream('');setStudentId('');setEditing(false);setCopyClass('');}}><option value="">Select class</option>{classes.map(c=><option key={c.name} value={c.name}>{c.name}</option>)}</select></label>
    </div>
    {validScope && <div className="fee-actions">
      <label className="school-settings-field">Stream<select value={stream} disabled={busy}
        onChange={event => { setStream(event.target.value); setStudentId(''); setEditing(false); setCopyClass(''); }}>
        <option value="">All streams</option>
        {streams.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label className="school-settings-field">Applicable students<select value={studentId} disabled={busy}
        onChange={event => { setStudentId(event.target.value); setEditing(false); setCopyClass(''); }}>
        <option value="">All eligible students</option>
        {classStudents.filter(student => !stream || student.stream === stream).map(student => (
          <option key={student.id} value={student.id}>{student.fullName} ({student.studentNumber})</option>
        ))}
      </select></label>
    </div>}
    {!validScope ? <p>Select an academic year, term and class to manage fees.</p> : <>
      <div className="fee-heading"><div><h3>{classTitle} {tab==='assignments'?'STUDENT ASSIGNMENTS':'SCHOOL FEES'}</h3><p>{periods?.academicYears.find(y=>y.id===year)?.name} · {periods?.academicYears.find(y=>y.id===year)?.periods.find(t=>t.id===term)?.name}</p></div>{tab!=='assignments' && <button className="fee-primary" type="button" onClick={()=>{setName(paymentTypes[0]);setCustom('');setAmount('');setFrequency('TERM');setEditing(true);}}>+ Add Payment Type</button>}</div>
      {tab!=='assignments' && <>
        <div className="fee-scroll"><table className="fee-table"><thead><tr><th>Payment type</th><th>Amount (GH₵)</th><th>Frequency</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        {items.map(item=><tr key={item.description}><td><strong>{item.description}</strong></td><td>{(item.amountPesewas/100).toFixed(2)}</td><td>{({TERM:'Termly',ADMISSION_ONCE:'Once on admission',MANUAL:'Manual'} as Record<string,string>)[item.frequency] || item.frequency}</td><td className="fee-active">Active</td><td><button type="button" onClick={()=>{setName(paymentTypes.includes(item.description)?item.description:'Custom');setCustom(item.description);setAmount((item.amountPesewas/100).toFixed(2));setFrequency(item.frequency);setEditing(true);}}>Edit</button><button className="fee-delete" type="button" disabled={busy || items.length <= 1} title={items.length <= 1 ? 'Keep at least one payment type in the template' : 'Remove this payment type from the selected template'} aria-label={'Delete ' + item.description} onClick={()=>void deleteFeeItem(item.description)}>Delete</button></td></tr>)}
        {!items.length && <tr><td colSpan={5}>No payment types configured for this class and period.</td></tr>}</tbody><tfoot><tr className="fee-total"><td>Total configured fees</td><td colSpan={4}>GH₵{(totalPesewas/100).toLocaleString("en-GH",{minimumFractionDigits:2,maximumFractionDigits:2})}</td></tr></tfoot></table></div>
        {editing && <form className="fee-editor" onSubmit={e=>{e.preventDefault();void saveTemplate();}}>
          <h3>Configure payment type</h3>
          <label className="school-settings-field">Payment type<select value={name} onChange={e=>setName(e.target.value)}>{[...paymentTypes,'Custom'].map(t=><option key={t}>{t}</option>)}</select></label>
          {name==='Custom' && <label className="school-settings-field">Custom payment type<input required value={custom} onChange={e=>setCustom(e.target.value)}/></label>}
          <label className="school-settings-field">Amount per student (GH₵)<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
          <label className="school-settings-field">Frequency<select value={frequency} onChange={e=>setFrequency(e.target.value)}><option value="TERM">Every term</option><option value="ADMISSION_ONCE">Once on admission</option><option value="MANUAL">Manual assignment</option></select></label>
          <div className="fee-actions"><button className="fee-primary" type="submit">Save Payment Type</button><button type="button" disabled={!!stream || !!studentId || !selectedClass?.studentCount} onClick={e=>void save(e)}>Assign Fee to Existing Students</button><button type="button" onClick={()=>setEditing(false)}>Cancel</button></div>
        </form>}
        <div className="fee-actions"><button className="fee-primary" type="button" disabled={!template || !eligibleStudents.length || !items.length} onClick={()=>void applyTemplate()}>Apply School Fees to Class</button><button type="button" disabled={!!stream || !!studentId || !items.length} onClick={()=>setCopyClass(classes.find(c=>c.name!==className)?.name || '')}>Copy Fees to Another Class</button></div>
        {copyClass && <div className="fee-editor"><label className="school-settings-field">Destination class<select value={copyClass} onChange={e=>setCopyClass(e.target.value)}>{classes.filter(c=>c.name!==className).map(c=><option key={c.name}>{c.name}</option>)}</select></label><div className="fee-actions"><button type="button" onClick={()=>void copyFees()}>Confirm copy</button><button type="button" onClick={()=>setCopyClass('')}>Cancel</button></div></div>}
        {!selectedClass?.studentCount && <p>No students enrolled in this class. Save payment types now and apply fees after enrolment.</p>}
      </>}
      {tab === 'assignments' && <>
        <p>Student fee obligations for this class and period.</p>
        {!filteredRows.length && <p>No student fee assignments.</p>}
        <div className="fee-scroll"><table className="fee-table">
          <thead><tr><th>Payment type</th><th>Student number</th><th>Billed (GH₵)</th>
            <th>Paid (GH₵)</th><th>Outstanding (GH₵)</th></tr></thead>
          <tbody>{filteredRows.map(row => <tr key={row.id}>
            <td>{String(row.data.feeName || '')}</td><td>{String(row.data.studentNumber || '')}</td>
            <td>{formatPesewas(row.data.billedPesewas)}</td><td>{formatPesewas(row.data.ledgerPaidPesewas)}</td>
            <td>{formatPesewas(row.data.ledgerOutstandingPesewas)}</td>
          </tr>)}</tbody>
          <tfoot><tr className="fee-total"><td colSpan={2}>Total student assignments</td>
            <td>{formatPesewas(totals.billed)}</td><td>{formatPesewas(totals.paid)}</td>
            <td>{formatPesewas(totals.outstanding)}</td></tr></tfoot>
        </table></div>
      </>}
    </>}
    </fieldset>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
  </section>;
}
