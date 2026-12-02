import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock3, MessageSquare, Paperclip, RefreshCw, Send, ShieldCheck, X } from 'lucide-react';
import { schoolFeedbackApi, type FeedbackReport, type SchoolFeedbackStatus } from '../../renderer/api';

type Attachment = { name: string; type: string; size: number; data: string; preview: string };

async function readAttachment(file: File): Promise<Attachment> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Choose a PNG, JPEG or WebP screenshot.');
  if (file.size > 5 * 1024 * 1024) throw new Error('The screenshot must be 5 MB or smaller.');
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('The screenshot could not be read.'));
    reader.readAsDataURL(file);
  });
  return { name: file.name, type: file.type, size: file.size, data, preview: URL.createObjectURL(file) };
}

const label = (value: string) => value.replaceAll('_', ' ').toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());

export function SchoolFeedbackPage() {
  const [form, setForm] = useState({ category: 'GENERAL_FEEDBACK', severity: 'LOW', module: 'School Management', subject: '', description: '' });
  const [reports, setReports] = useState<FeedbackReport[]>([]);
  const [status, setStatus] = useState<SchoolFeedbackStatus | null>(null);
  const [selected, setSelected] = useState<FeedbackReport | null>(null);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [reply, setReply] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const filteredReports = useMemo(() => reports.filter((report) => statusFilter === 'ALL' || report.status === statusFilter), [reports, statusFilter]);
  const reportCounts = useMemo(() => Object.fromEntries(['ALL','NEW','IN_PROGRESS','RESOLVED','CLOSED'].map((value) => [value, value === 'ALL' ? reports.length : reports.filter((report) => report.status === value).length])), [reports]);
  const connectionLabel = useMemo(() => {
    if (!status) return 'Checking Developer Console…';
    if (!status.configured) return 'Developer Console configuration required';
    if (!status.enrolled) return 'Waiting for secure device enrollment';
    if (status.pendingCount) return `${status.pendingCount} report event${status.pendingCount === 1 ? '' : 's'} queued`;
    return 'Developer Console connected';
  }, [status]);

  const load = async () => {
    setLoading(true); setError('');
    const [statusResult, reportsResult] = await Promise.allSettled([schoolFeedbackApi.status(), schoolFeedbackApi.list()]);
    if (statusResult.status === 'fulfilled') setStatus(statusResult.value);
    else setError(statusResult.reason instanceof Error ? statusResult.reason.message : 'Developer Console status is unavailable.');
    if (reportsResult.status === 'fulfilled') {
      setReports(reportsResult.value.reports ?? []);
      if (reportsResult.value.message) setNotice(reportsResult.value.message);
    } else setError(reportsResult.reason instanceof Error ? reportsResult.reason.message : 'Feedback history is unavailable.');
    setLoading(false);
  };

  useEffect(() => { void load(); }, []);
  useEffect(() => () => { if (attachment?.preview) URL.revokeObjectURL(attachment.preview); }, [attachment?.preview]);

  const chooseAttachment = async (file?: File) => {
    if (!file) return;
    try { setAttachment(await readAttachment(file)); setError(''); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'The screenshot could not be attached.'); }
  };

  const submit = async () => {
    setError(''); setNotice('');
    if (!form.subject.trim() || !form.description.trim()) { setError('Enter a subject and description before sending.'); return; }
    setSaving(true);
    try {
      const result = await schoolFeedbackApi.submit({
        ...form,
        attachmentName: attachment?.name,
        attachmentType: attachment?.type,
        attachmentData: attachment?.data,
      });
      setNotice(result.message);
      setStatus((current) => current ? { ...current, pendingCount: result.pendingCount, enrolled: result.sent || current.enrolled, state: result.sent ? 'CONNECTED' : current.state } : current);
      setForm((current) => ({ ...current, subject: '', description: '' }));
      setAttachment(null);
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The report could not be saved.'); }
    finally { setSaving(false); }
  };

  const sendReply = async () => {
    if (!selected || !reply.trim()) return;
    setSaving(true); setError('');
    try {
      const result = await schoolFeedbackApi.reply(selected.id, reply.trim());
      setNotice(result.message); setReply('');
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The reply could not be saved.'); }
    finally { setSaving(false); }
  };

  return <section className="school-support-page">
    <header className="school-support-heading">
      <div><span>HELP &amp; DIAGNOSTICS</span><h1>Feedback &amp; Support</h1><p>Send feedback, bug reports and support requests directly to the Yenkasa development team.</p></div>
      <button type="button" onClick={() => void load()} disabled={loading}><RefreshCw size={16} className={loading ? 'school-sync-spin' : ''} /> Refresh</button>
    </header>

    <div className={`school-support-connection ${status?.enrolled ? 'connected' : 'pending'}`}>
      {status?.enrolled ? <CheckCircle2 size={21} /> : <Clock3 size={21} />}
      <div><strong>{connectionLabel}</strong><small>Reports are saved to a durable local queue first. A “delivered” message is shown only after the Developer Console accepts the event.</small></div>
    </div>

    <div className="school-support-grid">
      <section className="school-support-card">
        <h2><MessageSquare size={20} /> Submit a report</h2>
        <div className="school-support-fields">
          <label>Report type<select value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}><option value="GENERAL_FEEDBACK">General feedback</option><option value="BUG">Bug report</option><option value="FEATURE_REQUEST">Feature request</option><option value="PERFORMANCE">Performance issue</option><option value="SYSTEM_ERROR">System error</option></select></label>
          <label>Priority<select value={form.severity} onChange={(event) => setForm((current) => ({ ...current, severity: event.target.value }))}><option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option><option value="CRITICAL">Critical</option></select></label>
          <label>Area<input maxLength={120} value={form.module} onChange={(event) => setForm((current) => ({ ...current, module: event.target.value }))} placeholder="e.g. Academic Year & Terms" /></label>
          <label>Subject<input maxLength={160} value={form.subject} onChange={(event) => setForm((current) => ({ ...current, subject: event.target.value }))} placeholder="Briefly describe the issue" /></label>
          <label className="wide">Description<textarea maxLength={2000} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} placeholder="What happened, what did you expect, and how can we reproduce it?" /><small>{form.description.length}/2,000</small></label>
        </div>
        <div className="school-support-attachment" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void chooseAttachment(event.dataTransfer.files?.[0]); }}><Paperclip size={17} /><span>{attachment ? `${attachment.name} · ${Math.ceil(attachment.size / 1024)} KB` : 'Optional screenshot: PNG, JPEG or WebP, maximum 5 MB'}</span><button type="button" onClick={() => fileInput.current?.click()}>{attachment ? 'Replace' : 'Browse'}</button>{attachment && <><button className="remove" type="button" aria-label="Remove screenshot" onClick={() => setAttachment(null)}><X size={15} /></button><img src={attachment.preview} alt="Screenshot preview" /></>}<input hidden ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void chooseAttachment(event.target.files?.[0])} /></div>
                {status?.reportInformation && <div className="school-support-report-info"><strong>Report Information (Automatically Included)</strong><dl><div><dt>School</dt><dd>{status.reportInformation.organizationName}</dd></div><div><dt>Industry</dt><dd>{status.reportInformation.industry}</dd></div><div><dt>Installation</dt><dd>{status.reportInformation.installationId}</dd></div><div><dt>Device</dt><dd>{status.reportInformation.deviceName}</dd></div><div><dt>Operating System</dt><dd>{status.reportInformation.operatingSystem}</dd></div><div><dt>Application Version</dt><dd>{status.reportInformation.applicationVersion}</dd></div><div><dt>Signed-in User</dt><dd>{status.reportInformation.userName} ({status.reportInformation.userRole})</dd></div></dl></div>}
        <div className="school-support-privacy"><ShieldCheck size={19} /><span><strong>Privacy protected</strong>No student records, fees, attendance, examination results, passwords or database credentials are sent. Only this report and sanitized application/device diagnostics are included.</span></div>
        {error && <p className="school-support-error"><AlertTriangle size={15} /> {error}</p>}
        {notice && <p className="school-support-notice">{notice}</p>}
        <div className="school-support-actions"><button type="button" className="secondary" disabled={saving} onClick={() => { setForm((current) => ({ ...current, subject: '', description: '' })); setAttachment(null); setError(''); }}>Clear</button><button type="button" className="primary" disabled={saving} onClick={() => void submit()}><Send size={16} /> {saving ? 'Saving report…' : 'Send to Developer Console'}</button></div>
      </section>

      <section className="school-support-card school-support-history">
        <h2>My Feedback</h2><p>View submitted reports and responses from the Yenkasa team.</p><div className="school-support-filters">{['ALL','NEW','IN_PROGRESS','RESOLVED','CLOSED'].map((value) => <button type="button" className={statusFilter===value?'active':''} onClick={()=>setStatusFilter(value)} key={value}>{label(value)} ({reportCounts[value]??0})</button>)}</div>
        {loading ? <div className="school-support-empty">Loading reports…</div> : filteredReports.length === 0 ? <div className="school-support-empty">No reports match this status.</div> : <div className="school-support-report-list">{filteredReports.map((report) => <button type="button" key={report.id} onClick={() => setSelected(report)}><span><b>{report.title}</b><small>{report.reference} · {new Date(report.submittedAt).toLocaleString()}</small></span><em>{label(report.status)}</em></button>)}</div>}
      </section>
    </div>

    {selected && <div className="school-support-dialog"><section><header><div><small>{selected.reference}</small><h2>{selected.title}</h2><span>{label(selected.category)} · {label(selected.status)}</span></div><button type="button" aria-label="Close report" onClick={() => setSelected(null)}><X /></button></header><p>{selected.description}</p><div className="school-support-messages">{selected.messages.length ? selected.messages.map((message) => <article className={message.author_type === 'DEVELOPER' ? 'developer' : ''} key={message.id}><strong>{message.author_name || (message.author_type === 'DEVELOPER' ? 'Yenkasa development team' : 'You')}</strong><p>{message.message}</p><small>{new Date(message.created_at).toLocaleString()}</small></article>) : <div className="school-support-empty">The development team has not replied yet.</div>}</div>{selected.status !== 'CLOSED' && <footer><textarea maxLength={2000} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Add information or reply…" /><button type="button" disabled={saving || !reply.trim()} onClick={() => void sendReply()}><Send size={15} /> Send reply</button></footer>}</section></div>}
  </section>;
}
