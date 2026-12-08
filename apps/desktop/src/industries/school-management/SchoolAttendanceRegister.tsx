import { useEffect, useState } from 'react';
import { schoolRecordsApi, type SchoolRecord } from '../../renderer/api';
import './school-attendance.css';

const statuses = ['PRESENT','ABSENT','LATE','EXCUSED'] as const;
const localDate = () => { const d=new Date(); return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'); };
export function SchoolAttendanceRegister({canCreate,canEdit}:{canCreate:boolean;canEdit:boolean}) {
  const [classes,setClasses]=useState<SchoolRecord[]>([]);
  const [students,setStudents]=useState<SchoolRecord[]>([]);
  const [records,setRecords]=useState<SchoolRecord[]>([]);
  const [className,setClassName]=useState('');
  const [stream,setStream]=useState('');
  const [date,setDate]=useState(localDate);
  const [marks,setMarks]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const load=async()=>{setLoading(true);setError('');try{const [roster,saved]=await Promise.all([schoolRecordsApi.attendanceRoster(),schoolRecordsApi.list('attendance')]);setClasses(roster.classes);setStudents(roster.students);setRecords(saved);}catch(e){setError(e instanceof Error?e.message:'Unable to load attendance');}finally{setLoading(false);}};
  useEffect(()=>{void load();},[]);
  const same=(a:unknown,b:string)=>String(a??'').trim().toLowerCase()===b.trim().toLowerCase();
  const classStudents=students.filter(s=>same(s.data.className,className));
  const streams=[...new Set(classStudents.map(s=>String(s.data.stream??'')).filter(Boolean))].sort();
  const roster=classStudents.filter(s=>!stream||same(s.data.stream,stream)).sort((a,b)=>String(a.data.lastName??'').localeCompare(String(b.data.lastName??'')));
  const existing=(student:SchoolRecord)=>records.find(r=>r.data.date===date&&same(r.data.studentNumber,student.recordKey));
  const value=(student:SchoolRecord)=>marks[student.recordKey]??String(existing(student)?.data.status??'');
  const editable=(student:SchoolRecord)=>existing(student)?canEdit:canCreate;
  const reset=()=>{setMarks({});setMessage('');setError('');};
  const save=async()=>{setBusy(true);setError('');setMessage('');let count=0;try{
    for(const student of roster){const old=existing(student),status=value(student);if(!editable(student)||!status||status===old?.data.status)continue;
      const payload={recordKey:old?.recordKey??date+':'+student.recordKey,data:{...old?.data,date,studentNumber:student.recordKey,className,status,stream:String(student.data.stream??'')}};
      const result=old?await schoolRecordsApi.update('attendance',old.id,payload):await schoolRecordsApi.create('attendance',payload);
      setRecords(previous=>[result.record,...previous.filter(r=>r.id!==result.record.id)]);count++;
    }
    setMarks({});setMessage(count+' attendance records saved locally.');
  }catch(e){setError(count+' records saved before the error. Retry remaining marks: '+(e instanceof Error?e.message:'Unable to save'));}finally{setBusy(false);}};
  return <section className="school-module-page school-attendance-register"><header><h1>Class Attendance Register</h1><p>Select a class and mark the students in its register.</p></header>
    <div className="school-module-panel"><div className="school-resource-form">
      <label className="school-config-field"><span>Class</span><select disabled={loading||busy} value={className} onChange={e=>{setClassName(e.target.value);setStream('');reset();}}><option value="">Select class</option>{classes.map(c=><option key={c.id} value={c.recordKey}>{String(c.data.name??c.recordKey)}</option>)}</select></label>
      <label className="school-config-field"><span>Date</span><input type="date" value={date} disabled={busy} onChange={e=>{setDate(e.target.value);reset();}}/></label>
      {streams.length>0&&<label className="school-config-field"><span>Stream</span><select value={stream} disabled={busy} onChange={e=>{setStream(e.target.value);reset();}}><option value="">All streams</option>{streams.map(x=><option key={x}>{x}</option>)}</select></label>}
    </div></div>
    {loading?<p role="status">Loading class registers…</p>:className&&<div className="school-module-panel"><h2>{className} — {roster.length} students</h2>
      <div className="attendance-totals">{statuses.map(status=><span key={status}>{status}: {roster.filter(s=>value(s)===status).length}</span>)}<span>Unmarked: {roster.filter(s=>!value(s)).length}</span></div>
      <button type="button" className="school-outline-button" disabled={busy||!roster.some(editable)} onClick={()=>setMarks(Object.fromEntries(roster.filter(editable).map(s=>[s.recordKey,'PRESENT'])))}>Mark all present</button>
      <div className="school-resource-table-wrap"><table className="school-resource-table"><thead><tr><th>Student</th><th>Student number</th>{statuses.map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{roster.map(student=><tr key={student.id}><td>{String(student.data.firstName??'')} {String(student.data.lastName??'')}</td><td>{student.recordKey}</td>{statuses.map(status=><td key={status}><input type="radio" name={'attendance-'+student.id} aria-label={student.recordKey+' '+status} checked={value(student)===status} disabled={busy||!editable(student)} onChange={()=>setMarks(old=>({...old,[student.recordKey]:status}))}/></td>)}</tr>)}</tbody></table></div>
      {!roster.length&&<p>No active students in this class.</p>}
      <button type="button" className="school-primary-button" disabled={busy||!date||!roster.length||roster.some(s=>!value(s))||!roster.some(s=>editable(s)&&value(s)!==existing(s)?.data.status)} onClick={()=>void save()}>{busy?'Saving attendance…':'Save class attendance'}</button>
    </div>}
    {error&&<p role="alert" className="school-config-error">{error}</p>}{message&&<p role="status" className="school-config-success">{message}</p>}
  </section>;
}
