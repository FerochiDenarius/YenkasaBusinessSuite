import { useEffect, useState, type FormEvent } from 'react';
import { schoolBooksApi, schoolFeesApi, schoolRecordsApi, type SchoolFeePeriods, type SchoolFeeStudent, type SchoolRecord } from '../../renderer/api';
import './school-book-allocation.css';

type Student = Pick<SchoolFeeStudent, 'id' | 'studentNumber' | 'className' | 'stream'>;
type Draft = { subject: string; bookTitle: string; authorPublisher: string; copies: string; unitPrice: string; required: boolean };
const emptyDraft: Draft = { subject: '', bookTitle: '', authorPublisher: '', copies: '1', unitPrice: '', required: true };
const text = (value: unknown) => typeof value === 'string' ? value : '';
const money = (pesewas: number) => new Intl.NumberFormat('en-GH', { style: 'currency', currency: 'GHS' }).format(pesewas / 100);

export function SchoolBookAllocationSettings() {
  const [periods, setPeriods] = useState<SchoolFeePeriods | null>(null);
  const [classes, setClasses] = useState<string[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [records, setRecords] = useState<SchoolRecord[]>([]);
  const [year, setYear] = useState('');
  const [term, setTerm] = useState('');
  const [className, setClassName] = useState('');
  const [stream, setStream] = useState('');
  const [draft, setDraft] = useState(emptyDraft);
  const [editing, setEditing] = useState<SchoolRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    let live = true;
    void Promise.all([
      schoolFeesApi.periods(), schoolFeesApi.assignmentTargets(),
      schoolRecordsApi.list('subjects'), schoolRecordsApi.list('class-book-allocations'),
    ]).then(([p, targets, subjectRecords, bookRecords]) => {
      if (!live) return;
      setPeriods(p); setYear(p.activeAcademicYearId); setTerm(p.activeTermId);
      setClasses(targets.classes.map(item => item.name)); setStudents(targets.students);
      setSubjects(subjectRecords.map(item => text(item.data.name)).filter(Boolean));
      setRecords(bookRecords.filter(item => item.data.allocationType !== 'STUDENT_ASSIGNMENT'));
    }).catch(reason => { if (live) setError(reason instanceof Error ? reason.message : 'Unable to load class books.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);
  const selectedYear = periods?.academicYears.find(item => item.id === year);
  const classStudents = students.filter(item => item.className === className);
  const streams = [...new Set(classStudents.map(item => item.stream || '').filter(Boolean))].sort();
  const eligibleStudents = classStudents.filter(item => !stream || item.stream === stream);
  const books = records.filter(item => item.data.academicYearId === year && item.data.termId === term &&
    item.data.className === className && text(item.data.stream) === stream);
  const scopeReady = Boolean(year && term && className);
  function resetDraft() { setDraft(emptyDraft); setEditing(null); }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !scopeReady) return;
    const copies = Number(draft.copies);
    const unitPricePesewas = draft.unitPrice ? Math.round(Number(draft.unitPrice) * 100) : 0;
    if (!draft.subject.trim() || !draft.bookTitle.trim() || !Number.isInteger(copies) || copies < 1 ||
      !Number.isSafeInteger(unitPricePesewas) || unitPricePesewas < 0 ||
      (draft.unitPrice && !/^\d+(\.\d{1,2})?$/.test(draft.unitPrice))) {
      setError('Enter a subject, book title, quantity and valid unit price.'); return;
    }
    if (books.some(item => item.id !== editing?.id && text(item.data.subject).trim().toLowerCase() === draft.subject.trim().toLowerCase() &&
      text(item.data.bookTitle).trim().toLowerCase() === draft.bookTitle.trim().toLowerCase())) {
      setError('This book is already configured for the selected class and period.'); return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      const data = { allocationType: 'CONFIGURATION', academicYearId: year, termId: term, className, stream,
        subject: draft.subject.trim(), bookTitle: draft.bookTitle.trim(), authorPublisher: draft.authorPublisher.trim(),
        copies, unitPricePesewas, required: draft.required };
      const result = editing
        ? await schoolRecordsApi.update('class-book-allocations', editing.id, { recordKey: editing.recordKey, data })
        : await schoolRecordsApi.create('class-book-allocations', { recordKey: `BOOK_CONFIG:${crypto.randomUUID()}`, data });
      setRecords(old => [...old.filter(item => item.id !== result.record.id), result.record]);
      resetDraft(); setMessage('Book configuration saved. Apply the list to allocate books to students.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save the book.'); }
    finally { setBusy(false); }
  }
  async function archive(record: SchoolRecord) {
    if (busy || !window.confirm(`Archive ${text(record.data.bookTitle)}? Existing student allocations will remain unchanged.`)) return;
    setBusy(true); setError(''); setMessage('');
    try { await schoolRecordsApi.deactivate('class-book-allocations', record.id);
      setRecords(old => old.filter(item => item.id !== record.id)); setMessage('Book archived. Historical allocations remain available.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to archive the book.'); }
    finally { setBusy(false); }
  }
  async function apply() {
    if (busy || !scopeReady || !books.length) return;
    setBusy(true); setError(''); setMessage('');
    try { const result = await schoolBooksApi.apply(year, term, className, stream);
      setMessage(`Applied ${books.length} book(s) to ${result.affectedStudents} student(s): ${result.created} new allocation(s), ${result.skipped} already allocated. No school fee charges were created.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to apply books.'); }
    finally { setBusy(false); }
  }
  return <div className="school-book-settings">
    <section className="school-settings-card school-book-scope">
      <h3>Class book list</h3><p>Choose the academic period and class before adding books.</p>
      <div className="school-book-fields">
        <label>Academic year<select value={year} onChange={event => { setYear(event.target.value); setTerm(''); resetDraft(); }}><option value="">Select year</option>{periods?.academicYears.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Academic term<select value={term} onChange={event => { setTerm(event.target.value); resetDraft(); }}><option value="">Select term</option>{selectedYear?.periods.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Class<select value={className} onChange={event => { setClassName(event.target.value); setStream(''); resetDraft(); }}><option value="">Select class</option>{classes.map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Stream<select value={stream} onChange={event => { setStream(event.target.value); resetDraft(); }}><option value="">All streams</option>{streams.map(item => <option key={item}>{item}</option>)}</select></label>
      </div>
      <p>{eligibleStudents.length} student(s) in the selected class and stream.</p>
    </section>
    {error && <p role="alert" className="school-settings-alert error">{error}</p>}
    {message && <p role="status" className="school-settings-alert success">{message}</p>}
    {loading && <p role="status">Loading class books…</p>}
    {scopeReady && <div className="school-book-grid">
      <form className="school-settings-card" onSubmit={event => void save(event)}>
        <h3>{editing ? 'Edit book' : 'Add book'}</h3>
        <div className="school-book-fields">
          <label>Subject<select required value={draft.subject} onChange={event => setDraft({ ...draft, subject: event.target.value })}><option value="">Select subject</option>{subjects.map(item => <option key={item}>{item}</option>)}</select></label>
          <label>Book title<input required maxLength={160} value={draft.bookTitle} onChange={event => setDraft({ ...draft, bookTitle: event.target.value })} /></label>
          <label>Author or publisher<input maxLength={160} value={draft.authorPublisher} onChange={event => setDraft({ ...draft, authorPublisher: event.target.value })} /></label>
          <label>Quantity per student<input required type="number" min="1" max="100000" value={draft.copies} onChange={event => setDraft({ ...draft, copies: event.target.value })} /></label>
          <label>Unit price (GHS, optional)<input inputMode="decimal" value={draft.unitPrice} onChange={event => setDraft({ ...draft, unitPrice: event.target.value })} /></label>
          <label>Status<select value={draft.required ? 'required' : 'optional'} onChange={event => setDraft({ ...draft, required: event.target.value === 'required' })}><option value="required">Required</option><option value="optional">Optional</option></select></label>
        </div>
        <div className="school-book-actions"><button type="submit" className="school-settings-primary" disabled={busy || !subjects.length}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add book'}</button>{editing && <button type="button" onClick={resetDraft}>Cancel</button>}</div>
      </form>
      <section className="school-settings-card school-book-list">
        <h3>{className} book list</h3><p>{books.length} configured book(s). Existing student allocations remain fixed when this list changes.</p>
        <div className="school-book-print-target"><h3>{className}{stream ? ` / ${stream}` : ''} · Book list</h3><p>{selectedYear?.name} · {selectedYear?.periods.find(item => item.id === term)?.name}</p>
          <table><thead><tr><th>Subject</th><th>Book</th><th>Author / Publisher</th><th>Qty</th><th>Unit price</th><th>Status</th><th className="school-book-screen-only">Actions</th></tr></thead>
            <tbody>{books.map(item => <tr key={item.id}><td>{text(item.data.subject)}</td><td>{text(item.data.bookTitle)}</td><td>{text(item.data.authorPublisher)}</td><td>{String(item.data.copies || 1)}</td><td>{money(Number(item.data.unitPricePesewas || 0))}</td><td>{item.data.required === false ? 'Optional' : 'Required'}</td><td className="school-book-screen-only"><button type="button" onClick={() => { setEditing(item); setDraft({ subject: text(item.data.subject), bookTitle: text(item.data.bookTitle), authorPublisher: text(item.data.authorPublisher), copies: String(item.data.copies || 1), unitPrice: item.data.unitPricePesewas ? String(Number(item.data.unitPricePesewas) / 100) : '', required: item.data.required !== false }); }}>Edit</button><button type="button" onClick={() => void archive(item)}>Archive</button></td></tr>)}</tbody></table>
          {!books.length && <p>No books configured for this class and period.</p>}
        </div>
        <div className="school-book-actions"><button type="button" className="school-settings-primary" disabled={busy || !books.length || !eligibleStudents.length} onClick={() => void apply()}>{busy ? 'Applying…' : 'Apply Books to Class'}</button><button type="button" disabled={!books.length} onClick={() => void window.desktopBridge?.print()}>Print class book list</button></div>
        <p>Applying books records each student's allocation. Billing books is a separate action in Fee Structure &amp; Payment Types.</p>
      </section>
    </div>}
  </div>;
}
