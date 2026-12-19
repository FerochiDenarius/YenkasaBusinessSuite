import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { schoolAssessmentApi, schoolReportApi, type SchoolReportContext, type AssessmentActivity, type AssessmentPair, type AssessmentTeacher, type AssessmentContext, type AssessmentRegister, type AssessmentStructure, type SchoolRecord } from '../../renderer/api';
import { hasSchoolPermission, useSchoolAuth, type SchoolIdentity } from './school-auth';
import { SchoolExamReviewPage } from './SchoolExamReviewPage';
import { teacherAssessmentChoices, assignmentPairsForSave } from './teacher-assessment-choices';
import './school-academic-reports.css';

const blankActivity = (): AssessmentActivity => ({ id: crypto.randomUUID(), name: '', maxMarks: 0 });
const name = (row: SchoolRecord) => String(row.data.name || row.recordKey);
const structureData = (row: SchoolRecord) => row.data as AssessmentStructure;
const messageOf = (error: unknown) => error instanceof Error ? error.message : 'Unable to save assessment.';

type AcademicTab = 'setup' | 'records' | 'review' | 'class' | 'assignments' | 'exams' | 'terminal';

export function academicReportTabs(identity: SchoolIdentity): Array<{ id: AcademicTab; label: string }> {
  const teacher = identity?.kind === 'staff' && identity.session.role === 'TEACHER';
  const canEntry = hasSchoolPermission(identity, 'school_assessment_entry');
  if (teacher) return canEntry ? [{ id: 'class', label: 'Class Assessment' }] : [];
  const canSetup = hasSchoolPermission(identity, 'school_assessment_setup');
  const canReview = hasSchoolPermission(identity, 'school_assessment_review');
  const tabs: Array<{ id: AcademicTab; label: string }> = [];
  if (canSetup) tabs.push({ id: 'setup', label: 'Assessment Setup' }, { id: 'assignments', label: 'Teacher Assignments' });
  if (canSetup || canReview || canEntry) tabs.push({ id: 'records', label: 'Assessment Records' });
  if (canReview) tabs.push({ id: 'review', label: 'Assessment Review' });
  if (hasSchoolPermission(identity, 'school_exam_reports_access')) tabs.push({ id: 'exams', label: 'Examination Results Reports' });
  if (hasSchoolPermission(identity, 'school_terminal_reports_access')) tabs.push({ id: 'terminal', label: 'Terminal Reports' });
  return tabs;
}

function AcademicResultReportsPanel({ mode }: { mode: 'report' | 'terminal' }) {
  const [reportContext, setReportContext] = useState<SchoolReportContext>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void schoolReportApi.context(mode === 'terminal' ? 'terminal' : 'exams').then(value => {
      if (active) setReportContext(value);
    }).catch(reason => {
      if (active) setError(messageOf(reason));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [revision, mode]);
  if (loading) return <div className="school-academic-panel" role="status">Loading {mode === 'terminal' ? 'terminal' : 'examination'} reports…</div>;
  if (error) return <div className="school-academic-panel"><p role="alert">{error}</p><button type="button" onClick={() => setRevision(value => value + 1)}>Retry</button></div>;
  return <SchoolExamReviewPage mode={mode} reportContext={reportContext} />;
}

export function SchoolAcademicReports({ initialTab }: { initialTab?: 'class' }) {
  const { identity } = useSchoolAuth();
  const teacher = identity?.kind === 'staff' && identity.session.role === 'TEACHER';
  const canSetup = !teacher && hasSchoolPermission(identity, 'school_assessment_setup');
  const canReview = !teacher && hasSchoolPermission(identity, 'school_assessment_review');
  const tabs = academicReportTabs(identity);
  const canTerminal = tabs.some(item => item.id === 'terminal');
  const canExamReports = tabs.some(item => item.id === 'exams');
  const hasAssessmentTabs = tabs.some(item => item.id !== 'terminal' && item.id !== 'exams');
  const [tab, setTab] = useState<AcademicTab>(teacher ? 'class' : initialTab === 'class' && hasAssessmentTabs ? 'records' : canSetup ? 'setup' : canReview ? 'review' : hasAssessmentTabs ? 'records' : canExamReports ? 'exams' : 'terminal');
  const [context, setContext] = useState<AssessmentContext>();
  const [register, setRegister] = useState<AssessmentRegister>();
  const registerGeneration = useRef(0);
  const [yearId, setYearId] = useState('');
  const [termId, setTermId] = useState('');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [reviewStructureId, setReviewStructureId] = useState('');
  const [title, setTitle] = useState('');
  const [totalRawMarks, setTotalRawMarks] = useState(100);
  const [caPercent, setCaPercent] = useState(40);
  const [examPercent, setExamPercent] = useState(60);
  const [activities, setActivities] = useState<AssessmentActivity[]>([blankActivity()]);
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]);
  const [replaceGroupId, setReplaceGroupId] = useState('');
  const [scores, setScores] = useState<Record<string, Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [comment, setComment] = useState('');
  const [assignmentTeachers, setAssignmentTeachers] = useState<AssessmentTeacher[]>([]);
  const [assignmentTeacherId, setAssignmentTeacherId] = useState('');
  const [assignmentPairs, setAssignmentPairs] = useState<AssessmentPair[]>([]);
  const [assignmentClass, setAssignmentClass] = useState('');
  const [assignmentSubject, setAssignmentSubject] = useState('');
  const [contextLoading, setContextLoading] = useState(true);
  const [contextError, setContextError] = useState('');
  const [refreshGeneration, setRefreshGeneration] = useState(0);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [assignmentLoading, setAssignmentLoading] = useState(false);
  const selectedTeacher = assignmentTeachers.find(item => item.id === assignmentTeacherId);
  const refreshAssignments = async () => {
    setAssignmentLoading(true);
    try {
      const data = await schoolAssessmentApi.teacherAssignments();
      setAssignmentTeachers(data.teachers);
      return data.teachers;
    } finally { setAssignmentLoading(false); }
  };
  useEffect(() => {
    if (tab === 'assignments' && canSetup) {
      void refreshAssignments().catch(reason => setError(messageOf(reason)));
    }
  }, [tab, canSetup]);
  const chooseTeacher = (id: string) => {
    setAssignmentTeacherId(id);
    setAssignmentPairs(assignmentTeachers.find(item => item.id === id)?.pairs ?? []);
    setAssignmentClass(''); setAssignmentSubject('');
  };
  const saveAssignments = async () => {
    setBusy(true); setError(''); setNotice('');
    try {
      const pairs = assignmentPairsForSave(assignmentPairs, assignmentClass, assignmentSubject);
      await schoolAssessmentApi.setTeacherAssignments(assignmentTeacherId, pairs);
      setAssignmentClass(''); setAssignmentSubject('');
      const next = await refreshAssignments();
      setAssignmentPairs(next.find(item => item.id === assignmentTeacherId)?.pairs ?? []);
      const savedTeacher = next.find(item => item.id === assignmentTeacherId);
      setNotice(savedTeacher?.hasEntryPermission ? 'Teacher assignments saved. The teacher can refresh Academic Reports.' : 'Teacher assignments saved, but Class Assessment Entry permission is still required.');
    } catch (reason) { setError(messageOf(reason)); } finally { setBusy(false); }
  };

  const loadContext = async () => {
    setContextLoading(true);
    setContextError('');
    try {
      const data = await schoolAssessmentApi.context();
      setContext(data);
      return data;
    } catch (reason) {
      if (teacher) setContext(undefined);
      setContextError(messageOf(reason));
      throw reason;
    } finally { setContextLoading(false); }
  };
  useEffect(() => { if (hasAssessmentTabs) void loadContext().catch(error => setError(messageOf(error))); }, [hasAssessmentTabs]);
  const year = context?.years.find(item => item.id === yearId);
  const availablePairs = context?.assignedPairs ?? [];
  const activeStructures = (context?.structures ?? []).filter(item => structureData(item).status === 'ACTIVE');
  const classOptions = context?.classes ?? [];
  const subjectOptions = context?.subjects ?? [];
  const teacherChoices = useMemo(() => teacherAssessmentChoices(context), [context]);
  const selectedChoice = teacherChoices.find(item => item.yearId === yearId &&
    item.termId === termId && item.classId === classId && item.subjectId === subjectId);
  const teacherStructureId = teacher ? selectedChoice?.structureId ?? '' : '';
  const teacherReady = !teacher || Boolean(selectedChoice);
  const chooseRegister = (key: string) => {
    const choice = teacherChoices.find(item => item.key === key);
    setYearId(choice?.yearId ?? '');
    setTermId(choice?.termId ?? '');
    setClassId(choice?.classId ?? '');
    setSubjectId(choice?.subjectId ?? '');
    setReviewStructureId('');
  };
  useEffect(() => {
    if (!teacher || !context || selectedChoice) return;
    // Prefer the current configured period, otherwise open a real available
    // register rather than defaulting to an unconfigured academic period.
    const first = teacherChoices[0];
    setYearId(first?.yearId ?? '');
    setTermId(first?.termId ?? '');
    setClassId(first?.classId ?? '');
    setSubjectId(first?.subjectId ?? '');
    setReviewStructureId('');
  }, [teacher, context, teacherChoices, selectedChoice]);
  const structureGroups = useMemo(() => {
    const groups = new Map<string, SchoolRecord[]>();
    for (const item of activeStructures) {
      const key = structureData(item).groupId;
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups.values()];
  }, [context]);
  const activityTotal = activities.reduce((sum, item) => sum + Number(item.maxMarks || 0), 0);

  const loadRegister = async () => {
    const generation = ++registerGeneration.current;
    if (!yearId || !termId || !classId || !subjectId || !teacherReady) { setRegister(undefined); setScores({}); setRegisterLoading(false); return; }
    setRegisterLoading(true); setError('');
    try {
      const next = await schoolAssessmentApi.register(yearId, termId, classId, subjectId, reviewStructureId);
      if (generation !== registerGeneration.current) return;
      setRegister(next);
      setScores(Object.fromEntries(next.students.map(student => [student.id,
        Object.fromEntries(Object.entries(student.scores).map(([key, value]) => [key, value == null ? '' : String(value)]))])));
    } catch (reason) { if (generation === registerGeneration.current) { setRegister(undefined); setError(messageOf(reason)); } }
    finally { if (generation === registerGeneration.current) setRegisterLoading(false); }
  };
  useEffect(() => { setRegister(undefined); setScores({}); if (tab === 'class' || tab === 'records') void loadRegister(); return () => { registerGeneration.current += 1; }; }, [tab, yearId, termId, classId, subjectId, reviewStructureId, teacherReady, teacherStructureId, refreshGeneration]);

  const saveStructure = async () => {
    setError(''); setNotice('');
    if (!title.trim() || !yearId || !termId || !selectedClasses.length || caPercent + examPercent !== 100 || totalRawMarks <= 0 || Math.abs(activityTotal - totalRawMarks) > 0.000001) {
      setError('Enter a name and period, select classes, and ensure grading percentages total 100 and activity marks match the configured total.'); return;
    }
    setBusy(true);
    try {
      const saved = await schoolAssessmentApi.apply({ name: title.trim(), yearId, termId, classIds: selectedClasses,
        caPercent, examPercent, totalRawMarks, activities, ...(replaceGroupId ? { replaceGroupId } : {}) });
      await loadContext();
      setNotice(`Assessment structure version ${saved.version} applied to ${saved.structures.length} class(es).`);
      setReplaceGroupId('');
    } catch (reason) { setError(messageOf(reason)); } finally { setBusy(false); }
  };
  const editStructure = (group: SchoolRecord[]) => {
    const data = structureData(group[0]);
    setTitle(data.name); setYearId(data.yearId); setTermId(data.termId);
    setTotalRawMarks(data.totalRawMarks ?? 100);
    setCaPercent(data.caPercent); setExamPercent(data.examPercent);
    setActivities(data.activities.map(item => ({ ...item })));
    setSelectedClasses(group.map(item => structureData(item).classId));
    setReplaceGroupId(data.groupId); setTab('setup'); setNotice('Editing creates a new version. Existing scores and results keep their original version.');
  };
  const saveSubmission = async (action: 'DRAFT' | 'SUBMITTED') => {
    setBusy(true); setError('');
    try {
      if (register) {
        for (const student of register.students) {
          for (const activity of structureData(register.structure).activities) {
            const current = scores[student.id]?.[activity.id] ?? '';
            const saved = student.scores[activity.id] == null ? '' : String(student.scores[activity.id]);
            if (current === saved) continue;
            if (current !== '' && (!Number.isFinite(Number(current)) || Number(current) < 0 || Number(current) > activity.maxMarks)) {
              throw new Error(`${activity.name} must be between 0 and ${activity.maxMarks}.`);
            }
            await schoolAssessmentApi.score(student.id, { yearId, termId, classId, subjectId,
              structureId: register.structure.id, activityId: activity.id, score: current === '' ? null : Number(current) });
          }
        }
      }
      await schoolAssessmentApi.submit({ yearId, termId, classId, subjectId, structureId: register?.structure.id, action });
      await loadRegister(); await loadContext();
      setNotice(action === 'DRAFT' ? 'Assessment draft saved.' : 'Assessment submitted for review.');
    } catch (reason) { setError(messageOf(reason)); } finally { setBusy(false); }
  };
  const review = async (id: string, action: 'APPROVED' | 'RETURNED') => {
    setBusy(true); setError('');
    try { await schoolAssessmentApi.review(id, action, comment); await loadContext(); await loadRegister(); setNotice(`Assessment ${action.toLowerCase()}.`); setComment(''); }
    catch (reason) { setError(messageOf(reason)); } finally { setBusy(false); }
  };

  const activityColumns = register ? structureData(register.structure).activities : [];
  const rawMax = register ? (structureData(register.structure).totalRawMarks ?? 100) : 100;
  const caMax = register ? structureData(register.structure).caPercent : 0;
  const writable = register?.status === 'DRAFT' || register?.status === 'RETURNED';

  const gradingValid = caPercent > 0 && examPercent > 0 && caPercent + examPercent === 100;
  const activitiesValid = Number.isFinite(totalRawMarks) &&
    totalRawMarks > 0 &&
    Math.abs(activityTotal - totalRawMarks) < 0.000001 && activities.every(item => item.name.trim() && Number.isFinite(item.maxMarks) && item.maxMarks > 0);
  return <section className="school-module-page school-academic-reports">
    <header className="school-academic-heading"><BookOpen size={30} /><div><h1>Academic Reports</h1><p>{teacher ? 'Record classwork, assignments, tests and project scores.' : 'Manage assessment structures, grading policies and student assessments.'}</p></div></header>
    <div className="school-academic-tabs" role="tablist" aria-label="Academic Reports">
      {tabs.map(({ id, label }) => <button key={id} type="button" role="tab" disabled={busy} aria-selected={tab === id} onClick={() => { setTab(id); setError(''); setNotice(''); }}>{label}</button>)}
    </div>
    {error && <p className="school-exam-review-alert error" role="alert">{error}</p>}
    {notice && <p className="school-exam-review-alert success" role="status">{notice}</p>}
    {tab === 'exams' && canExamReports && <div className="school-academic-panel"><AcademicResultReportsPanel key="exams" mode="report" /></div>}
    {tab === 'terminal' && canTerminal && <div className="school-academic-panel"><AcademicResultReportsPanel key="terminal" mode="terminal" /></div>}
    {tab === 'setup' && canSetup && <>
      <div className="school-academic-panel">
      <h2>Assessment structure</h2><p className="school-academic-muted">Choose a period and define the grading policy for selected classes.</p>
      <div className="school-academic-fields">
        <label>Structure name<input value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label>Academic year<select disabled={busy} value={yearId} onChange={event => { setYearId(event.target.value); setTermId(''); setReviewStructureId(''); }}><option value="">Select year</option>{context?.years.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Term<select disabled={busy} value={termId} onChange={event => { setTermId(event.target.value); setReviewStructureId(''); }}><option value="">Select term</option>{year?.periods.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Continuous assessment %<input type="number" min="1" max="99" value={caPercent} onChange={event => setCaPercent(Number(event.target.value))} /></label>
        <label>Final examination %<input type="number" min="1" max="99" value={examPercent} onChange={event => setExamPercent(Number(event.target.value))} /></label>
      </div>
      <div className="school-academic-presets">{[30,40,50].map(value => <button key={value} type="button" aria-pressed={caPercent === value && examPercent === 100-value} onClick={() => { setCaPercent(value); setExamPercent(100-value); }}>{value} / {100-value}</button>)}<span className={gradingValid ? 'school-academic-valid' : 'school-academic-invalid'}>Grading total: {caPercent + examPercent}%</span></div>
      </div>
      <div className="school-academic-panel">
      <div className="school-academic-section-heading"><div><h2>Assessment activities</h2><p className="school-academic-muted">Configure the total raw marks and allocate them across activities.</p></div><button type="button" onClick={() => setActivities(current => [...current, blankActivity()])}><Plus size={16} /> Add activity</button></div>
      <label>Total raw assessment marks
        <input type="number" min="0.01" step="0.01"
          value={totalRawMarks}
          onChange={event => setTotalRawMarks(Number(event.target.value))}
        />
      </label>
      {activities.map((activity,index) => <div className="school-academic-activity" key={activity.id}>
        <label>Activity {index + 1}<input value={activity.name} onChange={event => setActivities(current => current.map(item => item.id === activity.id ? { ...item, name: event.target.value } : item))} /></label>
        <label>Maximum marks<input type="number" min="0.01" max={totalRawMarks} step="0.01" value={activity.maxMarks} onChange={event => setActivities(current => current.map(item => item.id === activity.id ? { ...item, maxMarks: Number(event.target.value) } : item))} /></label>
        <button type="button" onClick={() => setActivities(current => current.filter(item => item.id !== activity.id))} aria-label={`Remove activity ${index + 1}`}><Trash2 size={16} /></button>
      </div>)}
      <div className="school-academic-total"><strong>Total allocated marks</strong><strong className={activitiesValid ? 'school-academic-valid' : 'school-academic-invalid'}>{Number(activityTotal.toFixed(2))}/{totalRawMarks}</strong></div>
      </div>
      <div className="school-academic-panel"><h2>Apply to classes</h2><p className="school-academic-muted">Select the classes that will follow this assessment structure.</p>
      <label className="school-academic-check"><input type="checkbox" checked={!!context?.classes.length && selectedClasses.length === context.classes.length} onChange={event => setSelectedClasses(event.target.checked ? (context?.classes ?? []).map(item => item.id) : [])} /> Select All</label>
      <div className="school-academic-classes">{context?.classes.map(item => <label className="school-academic-check" key={item.id}><input type="checkbox" checked={selectedClasses.includes(item.id)} onChange={event => setSelectedClasses(current => event.target.checked ? [...current,item.id] : current.filter(id => id !== item.id))} />{name(item)}</label>)}</div>
      <button type="button" className="school-academic-primary" disabled={busy || !gradingValid || !activitiesValid || !title.trim() || !yearId || !termId || !selectedClasses.length} onClick={() => void saveStructure()}>Save and Apply Structure</button>
      </div><div className="school-academic-panel"><h2>Existing structures</h2>{!structureGroups.length && <p className="school-academic-muted">No assessment structures have been configured.</p>}
      {structureGroups.map(group => { const item = structureData(group[0]); return <div className="school-academic-existing" key={item.groupId}><span>{item.name} · v{item.version} · {item.caPercent}/{item.examPercent} · {group.map(row => structureData(row).className).join(', ')}</span><button type="button" onClick={() => editStructure(group)}>View / Edit</button></div>; })}
      </div>
    </>}
    {tab === 'assignments' && canSetup && <div className="school-academic-panel">
      <h2>Teacher Assignments</h2>
      <p className="school-academic-muted">Assign classes and subjects directly to an active teacher account. Explicit assignments replace timetable-derived access for that teacher across academic periods. Saving an empty list removes their assigned access. Teachers receive a register only after an assessment structure is applied to the class and term.</p>
      <label>Teacher<select disabled={busy || assignmentLoading} value={assignmentTeacherId} onChange={event => chooseTeacher(event.target.value)}><option value="">Select teacher</option>{assignmentTeachers.map(item => <option key={item.id} value={item.id}>{item.fullName} ({item.username}){item.staffId ? ' · ' + item.staffId : ''}</option>)}</select></label>
      {assignmentLoading && <p role="status">Loading teacher accounts…</p>}
      {!assignmentLoading && !assignmentTeachers.length && <p>No active teacher accounts found. Create one in User Management.</p>}
      {selectedTeacher && <>
        {!selectedTeacher.hasEntryPermission && <p className="school-academic-invalid">This account cannot enter assessment scores yet. Grant Class Assessment Entry in Roles &amp; Permissions, then have the teacher sign in again.</p>}
        <p className="school-academic-muted">{selectedTeacher.configured ? 'Explicit assignments saved' : 'Currently using timetable-derived assignments'}</p>
        <div className="school-academic-fields">
          <label>Class<select disabled={busy} value={assignmentClass} onChange={event => setAssignmentClass(event.target.value)}><option value="">Select class</option>{context?.classes.map(item => <option key={item.id} value={item.id}>{name(item)}</option>)}</select></label>
          <label>Subject<select disabled={busy} value={assignmentSubject} onChange={event => setAssignmentSubject(event.target.value)}><option value="">Select subject</option>{context?.subjects.map(item => <option key={item.id} value={item.id}>{name(item)}</option>)}</select></label>
          <button type="button" disabled={busy || !assignmentClass || !assignmentSubject || assignmentPairs.some(pair => pair.classId === assignmentClass && pair.subjectId === assignmentSubject)} onClick={() => { setAssignmentPairs(current => assignmentPairsForSave(current, assignmentClass, assignmentSubject)); setAssignmentClass(''); setAssignmentSubject(''); }}><Plus size={16}/> Add assignment</button>
        </div>
        {assignmentPairs.map(pair => <div className="school-academic-existing" key={pair.classId + ':' + pair.subjectId}><span>{context?.classes.find(item => item.id === pair.classId)?.data.name as string ?? pair.classId} · {context?.subjects.find(item => item.id === pair.subjectId)?.data.name as string ?? pair.subjectId}</span><button type="button" disabled={busy} onClick={() => setAssignmentPairs(current => current.filter(item => item.classId !== pair.classId || item.subjectId !== pair.subjectId))}>Remove</button></div>)}
        {!assignmentPairs.length && !assignmentClass && !assignmentSubject && <p className="school-academic-muted">No class and subject assignments selected.</p>}
        {assignmentClass && assignmentSubject && !assignmentPairs.some(pair => pair.classId === assignmentClass && pair.subjectId === assignmentSubject) && <p className="school-academic-muted">The selected class and subject will be included when you save.</p>}
        <button type="button" className="school-academic-primary" disabled={busy || assignmentLoading} onClick={() => void saveAssignments()}>Save Teacher Assignments</button>
      </>}
    </div>}
    {(tab === 'class' || tab === 'records') && <>
      <div className="school-academic-panel"><h2>{teacher ? 'Class Assessment' : 'Assessment Records'}</h2><p className="school-academic-muted">{teacher ? 'Open an assigned register and save a draft to retain scores entered so far.' : 'Select a class and subject. Save a draft to retain scores entered so far.'}</p>
      {teacher ? <>
        <div className="school-academic-section-heading">
          <p className="school-academic-muted">{contextLoading ? 'Loading your assignments…' :
            contextError ? 'Unable to load assessment access. Check the error above and refresh.' :
            !availablePairs.length ? 'No class and subject assignment found for your account. Ask the headmaster to check Teacher Assignments.' :
            !teacherChoices.length ? 'Your classes are assigned, but the headmaster has not applied an assessment structure for any of them yet.' :
            'Choose an available assessment register.'}</p>
          <button type="button" disabled={busy || contextLoading || registerLoading} onClick={() => {
            setError('');
            void loadContext().then(() => setRefreshGeneration(value => value + 1)).catch(reason => setError(messageOf(reason)));
          }}>Refresh assignments</button>
        </div>
        {teacherChoices.length > 0 && <div className="school-academic-fields">
          <label>Assessment register<select disabled={busy || contextLoading} value={selectedChoice?.key ?? ''} onChange={event => chooseRegister(event.target.value)}>
            <option value="" disabled>Select assessment register</option>
            {teacherChoices.map(item => <option key={item.key} value={item.key}>{item.label}{item.current ? ' (current term)' : ''}</option>)}
          </select></label>
        </div>}
        {!contextLoading && !contextError && availablePairs.length > 0 && <div>
          {availablePairs.filter(pair => !teacherChoices.some(choice => choice.classId === pair.classId && choice.subjectId === pair.subjectId)).map(pair => <p key={pair.classId + ':' + pair.subjectId} className="school-academic-muted">{String(classOptions.find(item => item.id === pair.classId)?.data.name ?? classOptions.find(item => item.id === pair.classId)?.recordKey ?? pair.classId)} · {String(subjectOptions.find(item => item.id === pair.subjectId)?.data.name ?? subjectOptions.find(item => item.id === pair.subjectId)?.recordKey ?? pair.subjectId)} — Assessment setup pending</p>)}
        </div>}
      </> : <>
      <div className="school-academic-fields">
        <label>Academic year<select disabled={busy} value={yearId} onChange={event => { setYearId(event.target.value); setTermId(''); setReviewStructureId(''); }}><option value="">Select year</option>{context?.years.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Term<select disabled={busy} value={termId} onChange={event => { setTermId(event.target.value); setReviewStructureId(''); }}><option value="">Select term</option>{year?.periods.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Class<select disabled={busy} value={classId} onChange={event => { setClassId(event.target.value); setSubjectId(''); setReviewStructureId(''); }}><option value="">Select class</option>{classOptions.map(item => <option key={item.id} value={item.id}>{name(item)}</option>)}</select></label>
        <label>Subject<select disabled={busy} value={subjectId} onChange={event => { setSubjectId(event.target.value); setReviewStructureId(''); }}><option value="">Select subject</option>{subjectOptions.map(item => <option key={item.id} value={item.id}>{name(item)}</option>)}</select></label>
      </div>
      </>}
      </div>
      {registerLoading && teacherReady && <div className="school-academic-panel" role="status">Loading class assessment register…</div>}
      {register && teacherReady && <div className="school-academic-panel"><p className="school-academic-register-info"><CheckCircle2 size={16} /> {structureData(register.structure).name} · version {structureData(register.structure).version} · Continuous assessment /{caMax} · Status: {register.status}</p>
        <div className="school-exam-review-table-wrap"><table className="school-exam-review-table"><thead><tr><th>Student</th>{activityColumns.map(item => <th key={item.id}>{item.name} /{item.maxMarks}</th>)}<th>Total /{rawMax}</th><th>CA /{caMax}</th></tr></thead><tbody>
        {register.students.map(student => <tr key={student.id}><th scope="row">{student.studentName}<small>{student.studentNumber}</small></th>{activityColumns.map(activity => <td key={activity.id}><input aria-label={`${activity.name} score for ${student.studentName}`} type="number" min="0" max={activity.maxMarks} step="0.01" disabled={!writable || busy} value={scores[student.id]?.[activity.id] ?? ''} onChange={event => setScores(current => ({ ...current, [student.id]: { ...current[student.id], [activity.id]: event.target.value } }))} /></td>)}<td>{activityColumns.reduce((total, activity) => total + (Number(scores[student.id]?.[activity.id]) || 0), 0).toFixed(2)}</td><td>{activityColumns.every(activity => { const value = scores[student.id]?.[activity.id]; return value != null && value.trim() !== '' && Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= activity.maxMarks; }) ? (activityColumns.reduce((total, activity) => total + Number(scores[student.id]?.[activity.id]), 0) * caMax / rawMax).toFixed(2) : 'Pending'}</td></tr>)}
        </tbody></table></div>
        {!register.students.length && <p>No active students are enrolled in this class.</p>}
        {writable && <div className="school-exam-review-actions"><button type="button" disabled={busy} onClick={() => void saveSubmission('DRAFT')}>Save Draft</button><button type="button" disabled={busy} onClick={() => void saveSubmission('SUBMITTED')}>Submit Assessment</button></div>}
      </div>}
    </>}
    {tab === 'review' && canReview && <div className="school-academic-panel"><h2>Assessment Review</h2>{!(context?.submissions.length) && <p>No assessment submissions yet.</p>}{context?.submissions.map(row => { const item = row.data; return <div className="school-academic-existing" key={row.id}><span>{context.classes.find(c => c.id === item.classId)?.data.name as string ?? 'Class'} · {context.subjects.find(s => s.id === item.subjectId)?.data.name as string ?? 'Subject'} · {String(item.status)} · version {String(item.structureVersion)}</span><div><button type="button" onClick={() => { setYearId(String(item.yearId)); setTermId(String(item.termId)); setClassId(String(item.classId)); setSubjectId(String(item.subjectId)); setReviewStructureId(String(item.structureId)); setTab('records'); }}>View</button>{item.status === 'SUBMITTED' && <button type="button" disabled={busy} onClick={() => void review(row.id,'APPROVED')}>Approve</button>}{['SUBMITTED','APPROVED'].includes(String(item.status)) && <button type="button" disabled={busy} onClick={() => void review(row.id,'RETURNED')}>Reopen</button>}</div></div>; })}<label>Review comment<input value={comment} onChange={event => setComment(event.target.value)} /></label></div>}
  </section>;
}
