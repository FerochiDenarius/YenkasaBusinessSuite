import { useEffect, useState } from 'react';
import { BarChart3, BookOpen, Box, CalendarCheck, ClipboardList, FileText, GraduationCap, Users, Wallet } from 'lucide-react';
import { schoolRecordsApi, schoolReportApi, type SchoolFinancialReport, type SchoolRecord, type SchoolReportContext } from '../../renderer/api';
import { SchoolExamReviewPage } from './SchoolExamReviewPage';
import { createSchoolReportWorkbook, type ReportCell as Cell, type ReportTable as Table } from './school-report-workbook';
import './school-reports.css';

const categories = [
  { id: 'students', label: 'Student Reports', icon: GraduationCap, resources: ['students'] },
  { id: 'finance', label: 'Financial Reports', icon: Wallet, resources: [] },
  { id: 'attendance', label: 'Attendance Reports', icon: CalendarCheck, resources: ['attendance', 'students'] },
  { id: 'academic', label: 'Academic Reports', icon: BookOpen, resources: ['examinations'] },
  { id: 'results', label: 'Examination Results Reports', icon: ClipboardList, resources: ['exam-results', 'examinations'] },
  { id: 'terminal', label: 'Terminal Reports', icon: FileText, resources: ['exam-results', 'examinations', 'attendance'] },
  { id: 'staff', label: 'Staff Reports', icon: Users, resources: ['teachers'] },
  { id: 'inventory', deferred: true, label: 'Inventory Reports', icon: Box, resources: [] },
] as const;
type Category = typeof categories[number];
type Filters = { year: string; term: string; className: string; stream: string; student: string; subject: string; from: string; to: string; method: string; status: string; staff: string };
const defaults: Filters = { year: '', term: '', className: '', stream: '', student: '', subject: '', from: '', to: '', method: '', status: '', staff: '' };
const text = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
const normalize = (value: unknown) => text(value).trim().toLowerCase();
const matches = (value: unknown, filter: string) => !filter || normalize(value) === normalize(filter);
const options = (values: unknown[]) => [...new Set(values.map(text).filter(Boolean))].sort((a,b) => a.localeCompare(b, undefined, { numeric: true }));
const money = (value: number | undefined) => value === undefined ? '—' : new Intl.NumberFormat('en-GH', {style:'currency', currency:'GHS'}).format(value / 100);
const ghs = (pesewas: number) => Number((pesewas / 100).toFixed(2));
const studentName = (data: SchoolRecord['data']) => [data.firstName, data.lastName].map(text).filter(Boolean).join(' ');
const inRange = (value: unknown, from: string, to: string) => {
  const date = text(value).slice(0, 10);
  return (!from && !to) || (date !== '' && (!from || date >= from) && (!to || date <= to));
};

const financialTypes = [
  ['summary', 'Fee summary'], ['assignments', 'School fees assigned'], ['class', 'Class fee collection'],
  ['student', 'Student payment statements'], ['category', 'Fee category breakdown'],
  ['methods', 'Payment method breakdown'], ['daily', 'Daily collections'],
  ['transactions', 'Detailed transactions'], ['reversals', 'Reversed payments and adjustments'],
] as const;
type FinancialType = typeof financialTypes[number][0];

function financialTables(data: SchoolFinancialReport, kind: FinancialType, notes: string[]): Table[] {
  const heading = financialTypes.find(item => item[0] === kind)?.[1] || 'Financial report';
  const base = { title: heading, notes };
  const payments = data.payments.filter(item => item.status === 'completed');
  const aggregate = <T,>(items: T[], key: (item: T) => string, value: (item: T) => number) => {
    const values = new Map<string, number>();
    for (const item of items) values.set(key(item), (values.get(key(item)) || 0) + value(item));
    return [...values].sort((a, b) => a[0].localeCompare(b[0]));
  };
  switch (kind) {
    case 'summary':
      return [{ ...base, columns: ['Ledger measure', 'Value'], moneyColumns: [1], rows: [
        ['School fees assigned', ghs(data.assignedPesewas)],
        ['Total fees collected', ghs(data.collectedPesewas)],
        ['Outstanding fees', ghs(data.outstandingPesewas)],
        ['Previous-term arrears', ghs(data.previousArrearsPesewas)],
        ['Collection percentage', data.assignedPesewas ? `${(100 * data.collectedPesewas / data.assignedPesewas).toFixed(1)}%` : '0.0%'],
      ] }];
    case 'assignments':
      return [{ ...base, columns: ['Student ID', 'Student', 'Class', 'Fee category', 'Assigned', 'Collected', 'Outstanding'], moneyColumns: [4, 5, 6],
        rows: data.fees.map(item => [item.studentNumber, item.studentName, item.className, item.description, ghs(item.billedPesewas), ghs(item.paidPesewas), ghs(item.balancePesewas)]),
        total: ['Grand total', '', '', '', ghs(data.assignedPesewas), ghs(data.collectedPesewas), ghs(data.outstandingPesewas)] }];
    case 'class': {
      const groups = new Map<string, [number, number, number]>();
      for (const item of data.students) { const values = groups.get(item.className) || [0, 0, 0]; values[0] += item.assignedPesewas; values[1] += item.collectedPesewas; values[2] += item.outstandingPesewas; groups.set(item.className, values); }
      return [{ ...base, columns: ['Class', 'Assigned', 'Collected', 'Outstanding', 'Collection %'], moneyColumns: [1, 2, 3],
        rows: [...groups].sort((a, b) => a[0].localeCompare(b[0])).map(([name, values]) => [name, ghs(values[0]), ghs(values[1]), ghs(values[2]), values[0] ? `${(100 * values[1] / values[0]).toFixed(1)}%` : '0.0%']),
        total: ['Grand total', ghs(data.assignedPesewas), ghs(data.collectedPesewas), ghs(data.outstandingPesewas), data.assignedPesewas ? `${(100 * data.collectedPesewas / data.assignedPesewas).toFixed(1)}%` : '0.0%'] }];
    }
    case 'student':
      return [{ ...base, columns: ['Student ID', 'Student', 'Class', 'Assigned', 'Collected', 'Outstanding', 'Prior arrears'], moneyColumns: [3, 4, 5, 6],
        rows: data.students.map(item => [item.studentNumber, item.studentName, item.className, ghs(item.assignedPesewas), ghs(item.collectedPesewas), ghs(item.outstandingPesewas), ghs(item.previousArrearsPesewas)]),
        total: ['Grand total', '', '', ghs(data.assignedPesewas), ghs(data.collectedPesewas), ghs(data.outstandingPesewas), ghs(data.previousArrearsPesewas)] }];
    case 'category': {
      const groups = new Map<string, [number, number, number]>();
      for (const item of data.fees) { const values = groups.get(item.description) || [0, 0, 0]; values[0] += item.billedPesewas; values[1] += item.paidPesewas; values[2] += item.balancePesewas; groups.set(item.description, values); }
      return [{ ...base, columns: ['Fee category', 'Assigned', 'Collected', 'Outstanding'], moneyColumns: [1, 2, 3],
        rows: [...groups].sort((a, b) => a[0].localeCompare(b[0])).map(([name, values]) => [name, ...values.map(ghs)]),
        total: ['Grand total', ghs(data.assignedPesewas), ghs(data.collectedPesewas), ghs(data.outstandingPesewas)] }];
    }
    case 'methods':
      return [{ ...base, columns: ['Payment method', 'Amount received'], moneyColumns: [1], rows: aggregate(payments, item => item.method.replaceAll('_', ' '), item => item.amountPesewas).map(([name, amount]) => [name, ghs(amount)]), total: ['Grand total', ghs(payments.reduce((sum, item) => sum + item.amountPesewas, 0))] }];
    case 'daily':
      return [{ ...base, columns: ['Payment date', 'Amount received'], moneyColumns: [1], rows: aggregate(payments, item => item.createdAt.slice(0, 10), item => item.amountPesewas).map(([day, amount]) => [day, ghs(amount)]), total: ['Grand total', ghs(payments.reduce((sum, item) => sum + item.amountPesewas, 0))] }];
    case 'transactions':
      return [{ ...base, columns: ['Date', 'Receipt', 'Student ID', 'Student', 'Class', 'Method', 'Amount', 'Status', 'Cashier'], moneyColumns: [6],
        rows: data.payments.map(item => [item.createdAt.slice(0, 16).replace('T', ' '), item.receiptReference || item.receiptNumber, item.studentNumber, item.studentName, item.snapshot.className, item.method.replaceAll('_', ' '), ghs(item.amountPesewas), item.status, item.cashierName]),
        total: ['Completed total', '', '', '', '', '', ghs(payments.reduce((sum, item) => sum + item.amountPesewas, 0)), '', ''] }];
    case 'reversals': {
      const byPayment = new Map(data.payments.map(item => [item.id, item]));
      return [{ ...base, columns: ['Reversal date', 'Receipt', 'Student', 'Amount', 'Reason', 'Reversed by'], moneyColumns: [3],
        rows: data.reversals.map(item => { const payment = byPayment.get(item.paymentId); return [item.createdAt.slice(0, 16).replace('T', ' '), payment?.receiptReference || payment?.receiptNumber || '', payment?.studentName || '', ghs(payment?.amountPesewas || 0), item.reason, item.reversedByName]; }) }];
    }
  }
}

export function SchoolReportsPage({ resources }: { resources: string[] }) {
  const [category, setCategory] = useState<Category>(categories[0]);
  const [financialType, setFinancialType] = useState<FinancialType>('summary');
  const [filters, setFilters] = useState(defaults);
  const [records, setRecords] = useState<Record<string, SchoolRecord[]>>({});
  const [context, setContext] = useState<SchoolReportContext>();
  const [financialSummary, setFinancialSummary] = useState<SchoolFinancialReport>();
  const [report, setReport] = useState<Table[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const allowed = resources.join('|');
  const access = category.resources.every(key => resources.includes(key));
  const update = (patch: Partial<Filters>) => { setFilters(old => ({ ...old, ...patch })); setReport([]); setFinancialSummary(undefined); setNotice(''); };
  function select(next: Category) {
    setCategory(next); setFilters(defaults); setReport([]); setFinancialSummary(undefined); setPreview(false); setError(''); setNotice('');
  }
  useEffect(() => {
    let live = true;
    void schoolReportApi.context().then(value => { if (live) setContext(value); }).catch(e => { if (live) setError(String(e.message)); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    let live = true;
    setRecords({});
    const authorized = allowed.split('|');
    const keys = [...new Set([...category.resources, 'students', 'teachers'])].filter(key => authorized.includes(key));
    setBusy(true);
    void Promise.allSettled(keys.map(async key => [key, await schoolRecordsApi.list(key)] as const)).then(results => {
      if (!live) return;
      const loaded: Record<string, SchoolRecord[]> = {};
      for (const result of results) {
        if (result.status === 'fulfilled') loaded[result.value[0]] = result.value[1];
      }
      setRecords(loaded);
      setBusy(false);
    });
    return () => { live = false; };
  }, [category, allowed]);

  const { year, term, className, stream, student, subject, from, to, method, status, staff } = filters;
  const selectedYear = context?.academicYears.find(item => item.name === year);
  const selectedTerm = selectedYear?.periods.find(item => item.name === term);
  const students = records.students ?? [];
  const exams = records.examinations ?? [];
  const examCategory = ['academic', 'results', 'terminal'].includes(category.id);
  const classFilter = ['students', 'attendance', 'academic', 'results', 'terminal', 'finance'].includes(category.id);
  const studentFilter = ['students', 'attendance', 'results', 'terminal', 'finance'].includes(category.id);
  const transactionReport = category.id === 'finance' && ['methods', 'daily', 'transactions', 'reversals'].includes(financialType);
  const dateFilter = ['students', 'attendance', 'academic', 'results'].includes(category.id) || transactionReport;
  const classOptions = options([...students.map(item => item.data.className), ...exams.map(item => item.data.className)]);
  const streamOptions = options(students.filter(item => matches(item.data.className, className)).map(item => item.data.stream));
  const studentOptions = students.filter(item => matches(item.data.className, className) && matches(item.data.stream, stream));

  function generate() {
    setError(''); setNotice(''); setReport([]);
    if (from && to && from > to) { setError('The end date must be on or after the start date.'); return; }
    if (!access || category.resources.some(key => !records[key])) { setError('The required school records could not be loaded with this account.'); return; }
    const selectedStudents = studentOptions.filter(item => matches(item.data.studentNumber || item.recordKey, student));
    const studentsByNumber = new Map(selectedStudents.map(item => [normalize(item.data.studentNumber || item.recordKey), item.data]));
    const examsInScope = exams.filter(({data}) => matches(data.academicYear, year) && matches(data.period, term) &&
      matches(data.className, className) && matches(data.subject, subject) && inRange(data.date, from, to));
    const attendance = (records.attendance ?? []).filter(({data}) => studentsByNumber.has(normalize(data.studentNumber)) &&
      inRange(data.date, from, to) &&
      inRange(data.date, selectedTerm?.startDate || selectedYear?.startDate || '', selectedTerm?.endDate || selectedYear?.endDate || ''));
    const uniqueAttendance = [...new Map([...attendance].reverse().map(row => [
      normalize(row.data.studentNumber) + '|' + text(row.data.date).slice(0, 10), row,
    ])).values()];
    const title = category.label;
    const notes = ['Academic year: ' + year, 'Term: ' + term, 'Class: ' + className, 'Stream: ' + stream].filter(item => !item.endsWith(': '));
    const table = (columns: string[], rows: Cell[][]) => setReport([{title, notes, columns, rows}]);
    switch (category.id) {
      case 'students':
        table(['Student ID','Student','Class','Stream','Admission date'], selectedStudents.filter(({data}) => inRange(data.admissionDate, from,to))
          .map(({data,recordKey}) => [text(data.studentNumber || recordKey), studentName(data), text(data.className), text(data.stream), text(data.admissionDate)]));
        break;
      case 'staff':
        table(['Staff ID','Name','Role'], (records.teachers ?? []).filter(({data,recordKey}) => matches(data.staffNumber || recordKey, staff)).map(({data,recordKey}) => [text(data.staffNumber || recordKey), text(data.fullName), text(data.role)]));
        break;
      case 'finance': {
        if (!selectedYear || !selectedTerm) { setError('Choose an academic year and term.'); return; }
        setBusy(true);
        void schoolReportApi.financial({ academic_year_id: selectedYear.id, term_id: selectedTerm.id,
          class_name: className, stream, student_id: studentOptions.find(item => text(item.data.studentNumber || item.recordKey) === student)?.id || '',
          date_from: transactionReport ? from : '', date_to: transactionReport ? to : '',
          method: transactionReport ? method : '', status: transactionReport ? status : '',
        }).then(data => { setFinancialSummary(data); setReport(financialTables(data, financialType, [...notes,
          ...(transactionReport ? [`From: ${from || 'Any'}`, `To: ${to || 'Any'}`, `Method: ${method || 'All'}`, `Status: ${status || 'All'}`] : [])])); })
          .catch(reason => setError(reason instanceof Error ? reason.message : 'Unable to generate financial report.'))
          .finally(() => setBusy(false));
        break;
      }
      case 'attendance':
        table(['Date','Student ID','Student','Status'], uniqueAttendance.map(({data}) => [text(data.date),text(data.studentNumber), studentName(studentsByNumber.get(normalize(data.studentNumber))!),text(data.status)]));
        break;
      case 'academic':
        table(['Examination','Class','Subject','Date','Year','Term'], examsInScope.map(({data}) => [text(data.title),text(data.className),text(data.subject),text(data.date),text(data.academicYear),text(data.period)]));
        break;
      case 'results':
        setNotice('Official results require a recorded approval from the school examination system.');
        break;
      case 'terminal':
        setNotice('Terminal reports require approved results and separate class assessment and examination scores.');
        break;
      case 'inventory':
        setNotice('School inventory records are unavailable.'); break;
    }
  }
  const school = context?.profile;
  const field = (label: string, value: string, values: string[], onChange: (value: string) => void, empty = 'All') =>
    <label>{label}<select value={value} onChange={event => onChange(event.target.value)}><option value="">{empty}</option>
      {values.map(item => <option key={item}>{item}</option>)}</select></label>;
  const perform = async (format: 'print' | 'pdf') => {
    try {
      if (format === 'print') {
        if (await window.desktopBridge?.print() !== true) setNotice('Printing was cancelled or unavailable.');
        else setNotice('Report sent to the printer.');
      } else {
        const path = await window.desktopBridge?.exportPdf('Yenkasa-school-report.pdf', 'A4');
        setNotice(path ? `PDF saved to ${path}` : 'PDF export cancelled.');
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to export the report.'); }
  };
  const exportExcel = async () => {
    setError(''); setNotice('');
    try {
      const path = await window.desktopBridge?.exportSpreadsheet(createSchoolReportWorkbook(report), 'Yenkasa-school-report.xml');
      setNotice(path ? `Excel spreadsheet saved to ${path}` : 'Excel export cancelled.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to export the Excel spreadsheet.'); }
  };

  return <section className="school-module-page school-reports">
    <header className="school-reports-heading"><BarChart3 aria-hidden="true" /><div><h1>Reports</h1><p>Generate and manage school reports.</p></div></header>
    <div className="school-report-categories" role="tablist" aria-label="Report categories">
      {categories.map(({icon: Icon, ...item}) => <button key={item.id} type="button" role="tab" disabled={'deferred' in item || !item.resources.every(key => resources.includes(key))} aria-selected={category.id === item.id} className={category.id === item.id ? 'active' : ''} onClick={() => select({ ...item, icon: Icon })}>
        <Icon aria-hidden="true" /><strong>{item.label}{'deferred' in item ? ' · Coming soon' : ''}</strong>
      </button>)}
    </div>
    {category.id === 'finance' && !transactionReport && financialSummary && <div className="school-report-metrics">
      {[
        ['Assigned fees', money(financialSummary.assignedPesewas)],
        ['Fees collected', money(financialSummary.collectedPesewas)],
        ['Outstanding fees', money(financialSummary.outstandingPesewas)],
        ['Previous-term arrears', money(financialSummary.previousArrearsPesewas)],
      ].map(([label,value]) => <article key={label}><span>{label}</span><strong>{value}</strong></article>)}
    </div>}
    {category.id === 'results' || category.id === 'terminal' ? (
      <div className="school-report-dedicated">
        <SchoolExamReviewPage
          mode={category.id === 'terminal' ? 'terminal' : 'report'}
          reportContext={context}
        />
      </div>
    ) : <div className="school-report-workspace">
      <form className="school-report-controls" onSubmit={event => { event.preventDefault(); generate(); }}>
        <h2>Generate report</h2>
        <label>Report type<select value={category.id} onChange={event => select(categories.find(item => item.id === event.target.value)!)}>
          {categories.map(item => <option value={item.id} key={item.id} disabled={'deferred' in item}>{item.label}{'deferred' in item ? ' (Coming soon)' : ''}</option>)}
        </select></label>
        {category.id === 'finance' && <label>Financial report<select value={financialType} onChange={event => { setFinancialType(event.target.value as FinancialType); setReport([]); setFinancialSummary(undefined); setNotice(''); }}>
          {financialTypes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>}
        <div className="school-report-filters">
          {(examCategory || category.id === 'attendance' || category.id === 'finance') && <>
            {field('Academic year', year, context?.academicYears.map(item => item.name) ?? [], value => update({year:value,term:''}))}
            {field('Academic term', term, selectedYear?.periods.map(item => item.name) ?? [], value => update({term:value}))}
          </>}
          {classFilter && field('Class',className,classOptions,value => update({className:value,stream:'',student:''}))}
          {studentFilter && field('Stream',stream,streamOptions,value => update({stream:value,student:''}))}
          {studentFilter && <label>Student<select value={student} onChange={event => update({student:event.target.value})}><option value="">All students</option>
            {studentOptions.map(({id,data,recordKey}) => <option key={id} value={text(data.studentNumber || recordKey)}>{studentName(data)} ({text(data.studentNumber || recordKey)})</option>)}</select></label>}
          {examCategory && field('Subject',subject,options(exams.map(item => item.data.subject)),value => update({subject:value}))}
          {category.id === 'staff' && field('Staff member', staff, options((records.teachers ?? []).map(item => item.data.staffNumber || item.recordKey)), value => update({staff:value}))}
          {transactionReport && <>
            {field('Payment method', method, ['cash', 'mobile_money', 'bank_transfer'], value => update({method:value}))}
            {field('Payment status', status, ['completed', 'reversed'], value => update({status:value}))}
          </>}
          {dateFilter && <><label>From<input type="date" value={from} onChange={event => update({from:event.target.value})}/></label>
            <label>To<input type="date" value={to} onChange={event => update({to:event.target.value})}/></label></>}
        </div>
        <button type="submit" className="compact-primary" disabled={busy || !access}>{busy ? 'Loading records…' : 'Generate report'}</button>
        {!access && <p>Access to the underlying school records is required.</p>}
        {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
      </form>
      <section className="school-report-preview">
        <h2>Report preview</h2>
        {!report.length && <p>Generate a report to preview its records here.</p>}
        <div className={'school-report-documents' + (preview ? ' school-report-expanded' : '')}>
          {report.map((entry,index) => <article key={index} className="school-report-document">
            <header>
              {school?.logoRef && <img src={school.logoRef} alt="" />}
              <div>{school && <><strong>{school.schoolName}</strong><p>{[school.address,school.telephone,school.email].filter(Boolean).join(' · ')}</p></>}<h3>{entry.title}</h3></div>
            </header>
            <p className="school-report-generated">Generated {new Date().toLocaleString('en-GH')}</p>
            {entry.notes?.length ? <p className="school-report-filters-line">{entry.notes.join(' · ')}</p> : null}
            <table><thead><tr>{entry.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
              <tbody>{entry.rows.length ? entry.rows.map((row,i) => <tr key={i}>{row.map((cell,k) => <td key={k} className={entry.moneyColumns?.includes(k) ? 'school-report-money' : ''}>{entry.moneyColumns?.includes(k) && typeof cell === 'number' ? money(Math.round(cell * 100)) : cell}</td>)}</tr>) :
                <tr><td colSpan={entry.columns.length}>No matching records.</td></tr>}</tbody>
              {entry.total && <tfoot><tr>{entry.total.map((cell,k) => <th key={k} className={entry.moneyColumns?.includes(k) ? 'school-report-money' : ''}>{entry.moneyColumns?.includes(k) && typeof cell === 'number' ? money(Math.round(cell * 100)) : cell}</th>)}</tr></tfoot>}
            </table>
            <p className="school-report-page-number">Page {index + 1} of {report.length}</p>
          </article>)}
        </div>
        {report.length > 0 && <div className="school-report-actions">
          <button type="button" aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? 'Collapse preview' : 'Expand preview'}</button>
          <button type="button" onClick={() => void perform('print')}>Print</button>
          <button type="button" onClick={() => void perform('pdf')}>PDF</button>
          <button type="button" onClick={() => void exportExcel()}>Excel</button>
        </div>}
      </section>
    </div>}
  </section>;
}
