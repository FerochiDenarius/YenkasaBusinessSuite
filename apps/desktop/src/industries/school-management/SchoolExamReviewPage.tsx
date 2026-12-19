import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Send, Undo2 } from 'lucide-react';
import {
  schoolRecordsApi,
  schoolReportApi,
  schoolAssessmentApi,
  type AssessmentExamPreview,
  type SchoolRecord,
  type SchoolReportContext,
} from '../../renderer/api';
import { hasSchoolPermission, useSchoolAuth } from './school-auth';
import { createSchoolReportWorkbook } from './school-report-workbook';
import './school-exam-review.css';

type ReviewMode = 'entry' | 'report' | 'terminal';
type Assessment = { name: string; weight: number };
type ResultRow = {
  studentNumber: string;
  studentName: string;
  scores: Record<string, number | null>;
  absent: boolean;
  score?: number | null;
  grade?: string;
  remark?: string;
};

const displayExamDate = (value: string, time = false) => { const date = new Date(value); return value && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}), timeZone: 'UTC' }).format(date) : value; };
const recordText = (record: SchoolRecord, key: string) =>
  String(record.data[key] ?? '');
const objectValue = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? value as Record<string, unknown>
    : {};

function parseResults(record: SchoolRecord): ResultRow[] {
  if (!Array.isArray(record.data.results)) return [];
  return record.data.results.map((value) => {
    const row = objectValue(value);
    const rawScores = objectValue(row.scores);
    const scores = Object.fromEntries(
      Object.entries(rawScores).map(([name, score]) => [
        name,
        score === null || score === '' ? null : Number(score),
      ]),
    );
    if (row.examScore !== undefined) scores['Final Examination'] = row.examScore == null ? null : Number(row.examScore);
    return {
      studentNumber: String(row.studentNumber ?? ''),
      studentName: String(row.studentName ?? ''),
      scores,
      absent: row.absent === true,
      score: row.score == null || row.score === '' ? null : Number(row.score),
      grade: String(row.grade ?? ''),
      remark: String(row.remark ?? ''),
    };
  });
}

function makeRows(
  exam: SchoolRecord | undefined,
  students: SchoolRecord[],
  assessments: Assessment[],
  saved: SchoolRecord | undefined,
): ResultRow[] {
  const savedRows = saved ? parseResults(saved) : [];
  const byStudent = new Map(savedRows.map((row) => [row.studentNumber.toLowerCase(), row]));
  return students
    .filter((student) =>
      !exam || recordText(student, 'className').toLowerCase() ===
        recordText(exam, 'className').toLowerCase(),
    )
    .sort((left, right) =>
      recordText(left, 'lastName').localeCompare(recordText(right, 'lastName')),
    )
    .map((student) => {
      const studentNumber = recordText(student, 'studentNumber') || student.recordKey;
      const existing = byStudent.get(studentNumber.toLowerCase());
      return {
        studentNumber,
        studentName:
          [recordText(student, 'firstName'), recordText(student, 'lastName')]
            .filter(Boolean)
            .join(' ') || existing?.studentName || studentNumber,
        scores: Object.fromEntries(
          assessments.map((assessment) => [
            assessment.name,
            existing?.scores[assessment.name] ?? null,
          ]),
        ),
        absent: existing?.absent ?? false,
      };
    });
}

export function SchoolExamReviewPage({
  mode = 'entry',
  reportContext,
  onOpenAssessment,
}: {
  mode?: ReviewMode;
  reportContext?: SchoolReportContext;
  onOpenAssessment?: () => void;
}) {
  const { identity } = useSchoolAuth();
  const canEdit = hasSchoolPermission(identity, 'examinations_edit');
  const canSubmit = hasSchoolPermission(identity, 'examinations_create');
  const canReview = hasSchoolPermission(identity, 'examinations_review');
  const canApprove = hasSchoolPermission(identity, 'examinations_approve');
  const canPublish = hasSchoolPermission(identity, 'examinations_publish');
  const [exams, setExams] = useState<SchoolRecord[]>([]);
  const [students, setStudents] = useState<SchoolRecord[]>([]);
  const [attendance, setAttendance] = useState<SchoolRecord[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [assessmentPreview, setAssessmentPreview] = useState<AssessmentExamPreview>();
  const [submissions, setSubmissions] = useState<SchoolRecord[]>([]);
  const [examId, setExamId] = useState('');
  const [rows, setRows] = useState<ResultRow[]>([]);
  const [reviewComment, setReviewComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const selectedExam = exams.find((exam) => exam.id === examId);
  const actorId = identity?.kind === 'staff'
    ? identity.session.userId
    : identity?.kind === 'owner'
      ? 'HQ_OWNER'
      : '';
  const ownSubmission = submissions.find((record) =>
    recordText(record, 'examinationId') === examId &&
    recordText(record, 'createdByUserId') === actorId,
  );
  const ownEditableSubmission =
    ownSubmission &&
    ['DRAFT', 'RETURNED'].includes(recordText(ownSubmission, 'status'))
      ? ownSubmission
      : undefined;
  const selectedSubmissions = submissions.filter(
    (record) => recordText(record, 'examinationId') === examId,
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const list = (resource: string) => mode === 'entry' ? schoolRecordsApi.list(resource)
      : schoolReportApi.academicRecords(resource, mode === 'terminal' ? 'terminal' : 'exams');
    const requests = [
      list('examinations'),
      list('exam-results'),
      ...(mode === 'entry'
        ? [schoolRecordsApi.list('students')]
        : []),
      ...(mode === 'terminal' ? [list('attendance')] : []),
    ];
    void Promise.allSettled(requests)
      .then((settled) => {
        const result = settled.map(item=>item.status==='fulfilled'?item.value:[]);
        const failure = settled.find(item=>item.status==='rejected');
        if (active && failure?.status==='rejected') setError(failure.reason instanceof Error ? failure.reason.message : 'Some examination data could not be loaded.');
        if (!active) return;
        const [examRecords, resultRecords] = result;
        setExams(examRecords);
        setSubmissions(resultRecords.filter(
          (record) => record.data.submissionType === 'EXAM_RESULTS_SUBMISSION',
        ));
        if (mode === 'entry') {
          if (result[2]) setStudents(result[2]);
        }
        if (mode === 'terminal' && result[2]) setAttendance(result[2]);
        setExamId((current) => current || examRecords[0]?.id || '');
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error
            ? reason.message
            : 'Unable to load examination results.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mode, actorId, refreshVersion]);

  useEffect(() => {
    if (mode !== 'entry' || !examId) return;
    let active = true;
    void schoolAssessmentApi.examPreview(examId).then(value => {
      if (!active) return;
      setAssessmentPreview(value);
      setAssessments([{ name: 'Final Examination', weight: Number(value.structure.data.examPercent) }]);
      setError('');
    }).catch(reason => {
      if (!active) return;
      setAssessmentPreview(undefined);
      setAssessments([]);
      setError(reason instanceof Error ? reason.message : 'Assessment structure is unavailable.');
    });
    return () => { active = false; };
  }, [mode, examId, refreshVersion]);

  useEffect(() => {
    if (mode !== 'entry') return;
    setRows(makeRows(selectedExam, students, assessments, ownEditableSubmission));
  }, [assessments, mode, ownEditableSubmission, selectedExam, students]);

  const publishedRows = useMemo(
    () => selectedSubmissions
      .filter((record) => recordText(record, 'status') === 'PUBLISHED')
      .flatMap((record) => parseResults(record).map((row) => ({ ...row, examName: recordText(record, 'examName') }))),
    [selectedSubmissions],
  );

  const changeScore = (studentNumber: string, assessment: string, value: string) => {
    setRows((current) => current.map((row) =>
      row.studentNumber === studentNumber
        ? {
            ...row,
            scores: {
              ...row.scores,
              [assessment]: value === '' ? null : Number(value),
            },
          }
        : row,
    ));
  };

  const saveDraft = async (submit: boolean) => {
    if (!selectedExam) {
      setError('Choose an examination first.');
      return;
    }
    if (!canEdit || (submit && !canSubmit)) {
      setError('Your school role does not allow this action.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    const status = submit ? 'SUBMITTED' :
      ownEditableSubmission ? recordText(ownEditableSubmission, 'status') : 'DRAFT';
    const data = {
      submissionType: 'EXAM_RESULTS_SUBMISSION',
      assessmentMode: 'ACADEMIC_REPORTS_V1',
      examinationId: selectedExam.id,
      status,
      results: rows.map((row) => ({
        studentNumber: row.studentNumber,
        examScore: row.scores['Final Examination'],
        absent: row.absent,
      })),
    };
    try {
      let saved = ownEditableSubmission
        ? await schoolRecordsApi.update('exam-results', ownEditableSubmission.id, {
            recordKey: ownEditableSubmission.recordKey,
            data,
          }).then((result) => result.record)
        : await schoolRecordsApi.create('exam-results', {
            recordKey: `${selectedExam.id}:${actorId || 'owner'}`,
            data: { ...data, status: 'DRAFT' },
          }).then((result) => result.record);
      if (submit && recordText(saved, 'status') !== 'SUBMITTED') {
        const draft = saved;
        try {
          saved = (await schoolRecordsApi.update('exam-results', draft.id, {
            recordKey: draft.recordKey,
            data: { ...data, status: 'SUBMITTED' },
          })).record;
        } catch (reason) {
          setSubmissions((current) => [
            draft,
            ...current.filter((record) => record.id !== draft.id),
          ]);
          throw reason;
        }
      }
      setSubmissions((current) => [
        saved,
        ...current.filter((record) => record.id !== saved.id),
      ]);
      if (submit && recordText(saved,'status') !== 'SUBMITTED') throw new Error('The server did not confirm submission for review.');
      setMessage(submit ? 'Examination results submitted for review.' : 'Draft saved.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save results.');
    } finally {
      setSaving(false);
    }
  };

  const transition = async (
    record: SchoolRecord,
    status: 'RETURNED' | 'APPROVED' | 'PUBLISHED',
  ) => {
    const permission = status === 'RETURNED'
      ? canReview
      : status === 'APPROVED'
        ? canApprove
        : canPublish;
    if (!permission) {
      setError('Your school role does not allow this review action.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const result = await schoolRecordsApi.update('exam-results', record.id, {
        recordKey: record.recordKey,
        data: {
          ...record.data,
          status,
          reviewerComment: reviewComment.trim(),
        },
      });
      setSubmissions((current) =>
        current.map((item) => item.id === record.id ? result.record : item),
      );
      setReviewComment('');
      setMessage(`Results ${status.toLowerCase()}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to update results.');
    } finally {
      setSaving(false);
    }
  };

  const title = mode === 'entry'
    ? 'Examination Results'
    : mode === 'terminal'
      ? 'Terminal Reports'
      : 'Examination Results Reports';

  return (
    <section className="school-exam-review">
      <header className="school-exam-review-heading">
        <div>
          <h2>{title}</h2>
          <p>
            {mode === 'entry'
              ? 'Continuous assessment is loaded from approved Academic Reports. Enter final examination marks only.'
              : mode === 'report' ? 'Review and approve examination results submitted by teachers.' : 'View published examination results.'}
          </p>
        </div>
        {mode === 'report' && <button type="button" disabled={loading || saving} onClick={()=>setRefreshVersion(v=>v+1)}>Refresh submissions</button>}
        {mode !== 'report' && <label>
          Examination
          <select
            value={examId}
            onChange={(event) => {
              setExamId(event.target.value);
              setMessage('');
              setError('');
            }}
          >
            <option value="">Select an examination</option>
            {exams.filter(exam => mode !== 'entry' || !recordText(exam, 'title').toLowerCase().includes('test')).map((exam) => (
              <option key={exam.id} value={exam.id}>
                {recordText(exam, 'title')} · {recordText(exam, 'className')} · {recordText(exam, 'period')}
              </option>
            ))}
          </select>
        </label>}
      </header>
      {error && <p className="school-exam-review-alert error" role="alert">{error}</p>}
      {message && <p className="school-exam-review-alert success" role="status">{message}</p>}
      {loading ? (
        <p>Loading examinations and saved results…</p>
      ) : !examId && mode !== 'report' ? (
        <p className="school-exam-review-empty">No examinations are available for this account.</p>
      ) : mode === 'entry' ? (
        <>
          {!assessments.length && (
            <p className="school-exam-review-alert error">
              Apply an assessment structure in Academic Reports before entering final examination results.
            </p>
          )}
          {assessmentPreview && assessmentPreview.students.some(item => item.assessmentStatus !== 'FINALIZED') &&
            <p className="school-exam-review-status">Assessment Pending or Not Submitted. Examination marks can be saved as drafts. Final submission waits for approved assessment records. {onOpenAssessment && <button type="button" onClick={onOpenAssessment}>Open Class Assessment</button>}</p>}
          {ownSubmission && (
            <p className="school-exam-review-status">
              Your submission is {recordText(ownSubmission, 'status').toLowerCase()}.
              {recordText(ownSubmission, 'reviewerComment') &&
                ` Reviewer comment: ${recordText(ownSubmission, 'reviewerComment')}`}
            </p>
          )}
          {ownSubmission && !ownEditableSubmission && (
            <p className="school-exam-review-status">
              This submission is locked while it is under review or after publication.
            </p>
          )}
          {canEdit && assessments.length > 0 && (!ownSubmission || ownEditableSubmission) && (
            <>
              <div className="school-exam-review-table-wrap">
                <table className="school-exam-review-table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Assessment /{Number(assessmentPreview?.structure.data.caPercent ?? 0)} (automatic)</th>
                      {assessments.map((assessment) => (
                        <th key={assessment.name}>
                          {assessment.name} (/{assessment.weight})
                        </th>
                      ))}
                      <th>Total /100</th>
                      <th>Absent</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.studentNumber}>
                        <th scope="row">
                          {row.studentName}<small>{row.studentNumber}</small>
                        </th>
                        <td>{assessmentPreview?.students.find(item => item.studentNumber.toLowerCase() === row.studentNumber.toLowerCase())?.weightedAssessment ?? 'Assessment Pending'}</td>
                        {assessments.map((assessment) => (
                          <td key={assessment.name}>
                            <input
                              aria-label={`${assessment.name} score for ${row.studentName}`}
                              type="number"
                              min="0"
                              max={assessment.weight}
                              step="0.01"
                              disabled={row.absent}
                              value={row.scores[assessment.name] ?? ''}
                              onChange={(event) =>
                                changeScore(row.studentNumber, assessment.name, event.target.value)
                              }
                            />
                          </td>
                        ))}
                        <td>{(() => { const ca = assessmentPreview?.students.find(item => item.studentNumber.toLowerCase() === row.studentNumber.toLowerCase())?.weightedAssessment; const exam = row.scores['Final Examination']; return ca == null || exam == null ? 'Pending' : (ca + exam).toFixed(2); })()}</td>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Mark ${row.studentName} absent`}
                            checked={row.absent}
                            onChange={(event) =>
                              setRows((current) => current.map((item) =>
                                item.studentNumber === row.studentNumber
                                  ? { ...item, absent: event.target.checked }
                                  : item,
                              ))
                            }
                          />
                        </td>
                      </tr>
                    ))}
                    {!rows.length && (
                      <tr><td colSpan={assessments.length + 4}>No active students are enrolled in this class.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="school-exam-review-actions">
                <button type="button" disabled={saving || !rows.length} onClick={() => void saveDraft(false)}>
                  Save draft
                </button>
                <button type="button" disabled={saving || !rows.length || !canSubmit || !assessmentPreview?.students.length || assessmentPreview.students.some(item => item.assessmentStatus !== 'FINALIZED')} onClick={() => void saveDraft(true)}>
                  <Send size={15} /> Submit for review
                </button>
              </div>
            </>
          )}
          <SubmissionQueue
            records={selectedSubmissions}
            canReview={canReview}
            canApprove={canApprove}
            canPublish={canPublish}
            saving={saving}
            comment={reviewComment}
            onComment={setReviewComment}
            onTransition={transition}
          />
        </>
      ) : mode === 'terminal' ? (
        <TerminalTable
          submissions={publishedRows}
          attendance={attendance}
          exam={selectedExam}
          reportContext={reportContext}
        />
      ) : (
        <ReviewDashboard records={submissions} exams={exams} saving={saving} reportContext={reportContext}
          canReview={canReview} canApprove={canApprove} canPublish={canPublish}
          comment={reviewComment} onComment={setReviewComment} onTransition={transition} />
      )}
    </section>
  );
}

function SubmissionQueue({
  records,
  canReview,
  canApprove,
  canPublish,
  saving,
  comment,
  onComment,
  onTransition,
}: {
  records: SchoolRecord[];
  canReview: boolean;
  canApprove: boolean;
  canPublish: boolean;
  saving: boolean;
  comment: string;
  onComment: (value: string) => void;
  onTransition: (record: SchoolRecord, status: 'RETURNED' | 'APPROVED' | 'PUBLISHED') => void;
}) {
  return (
    <section className="school-exam-review-queue">
      <h3>Submission and review status</h3>
      {!records.length && <p>No submissions have been saved for this examination.</p>}
      {records.map((record) => {
        const status = recordText(record, 'status');
        return (
          <article key={record.id}>
            <div>
              <strong>{recordText(record, 'createdByName') || 'School user'}</strong>
              <span>{status} · {parseResults(record).length} student results</span>
              {recordText(record, 'reviewerComment') && (
                <p>{recordText(record, 'reviewerComment')}</p>
              )}
            </div>
            {status === 'SUBMITTED' && (canReview || canApprove) && (
              <div className="school-exam-review-actions">
                {canReview && (
                  <button
                    type="button"
             disabled={saving || !comment.trim()}
             onClick={() => onTransition(record, 'RETURNED')}
                  >
             <Undo2 size={15} /> Return
                  </button>
                )}
                {canReview && (
                  <input
             aria-label="Reviewer comment"
             placeholder="Comment required to return"
             value={comment}
             onChange={(event) => onComment(event.target.value)}
                  />
                )}
                {canApprove && (
                  <button
             type="button"
             disabled={saving}
             onClick={() => onTransition(record, 'APPROVED')}
                  >
             <Check size={15} /> Approve
                  </button>
                )}
              </div>
            )}
            {status === 'APPROVED' && canPublish && (
              <button
                type="button"
                disabled={saving}
                onClick={() => onTransition(record, 'PUBLISHED')}
              >
                Publish results
              </button>
            )}
          </article>
        );
      })}
    </section>
  );
}

function TerminalTable({
  submissions,
  attendance,
  exam,
  reportContext,
}: {
  submissions: Array<ResultRow & { examName: string }>;
  attendance: SchoolRecord[];
  exam?: SchoolRecord;
  reportContext?: SchoolReportContext;
}) {
  const year = String(exam?.data.academicYear ?? '');
  const period = String(exam?.data.period ?? '');
  const className = String(exam?.data.className ?? '');
  const academicYear = reportContext?.academicYears.find((item) => item.name === year);
  const academicTerm = academicYear?.periods.find((item) => item.name === period);
  const startDate = academicTerm?.startDate || academicYear?.startDate || '';
  const endDate = academicTerm?.endDate || academicYear?.endDate || '';
  const terminalRows = submissions.map((row) => {
    const studentAttendance = attendance.filter((entry) =>
      String(entry.data.studentNumber ?? '').toLowerCase() === row.studentNumber.toLowerCase() &&
      (!entry.data.academicYear || String(entry.data.academicYear) === year) &&
      (!entry.data.period || String(entry.data.period) === period) &&
      (!startDate || String(entry.data.date ?? '').slice(0, 10) >= startDate) &&
      (!endDate || String(entry.data.date ?? '').slice(0, 10) <= endDate),
    );
    const present = studentAttendance.filter((entry) =>
      ['PRESENT', 'LATE'].includes(String(entry.data.status ?? '').toUpperCase()),
    ).length;
    const rate = studentAttendance.length
      ? `${Math.round((present / studentAttendance.length) * 100)}%`
      : startDate || endDate
        ? 'No attendance in term'
        : 'Term dates are not configured';
    return [row.studentName, row.studentNumber, row.score ?? '—', row.grade ?? '—', row.remark ?? '—', rate];
  });
  return (
    <div className="school-exam-review-table-wrap">
      <p>{className}{year ? ` · ${year}` : ''}{period ? ` · ${period}` : ''}</p>
      <table className="school-exam-review-table">
        <thead><tr><th>Student</th><th>Student ID</th><th>Score</th><th>Grade</th><th>Remark</th><th>Attendance</th></tr></thead>
        <tbody>
          {terminalRows.map((row, index) => (
            <tr key={String(row[1]) + index}>
              {row.map((cell, cellIndex) => (
                cellIndex === 0
                  ? <th scope="row" key={cellIndex}>{cell}</th>
                  : <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))}
          {!terminalRows.length && <tr><td colSpan={6}>No published results for this examination.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

const reviewTabs = [
  ['SUBMITTED', 'Pending Review'], ['APPROVED', 'Approved Results'],
  ['PUBLISHED', 'Published Results'], ['RETURNED', 'Returned for Correction'],
  ['ANALYTICS', 'Analytics'],
] as const;

function ReviewDashboard({ records, exams, saving, canReview, canApprove, canPublish, comment, onComment, onTransition, reportContext }: {
  records: SchoolRecord[]; exams: SchoolRecord[]; saving: boolean; reportContext?: SchoolReportContext;
  canReview: boolean; canApprove: boolean; canPublish: boolean;
  comment: string; onComment: (value: string) => void;
  onTransition: (record: SchoolRecord, status: 'RETURNED' | 'APPROVED' | 'PUBLISHED') => void;
}) {
  const [referenceOptions, setReferenceOptions] = useState<Record<string, string[]>>({});
  useEffect(() => {
    let active = true;
    void Promise.allSettled(['classes','subjects','teachers'].map(resource => schoolRecordsApi.list(resource))).then(results => {
      if (!active) return;
      const names = (index: number, key: string) => {
        const result = results[index];
        return result.status === 'fulfilled' ? result.value.map(record => recordText(record,key) || record.recordKey) : [];
      };
      setReferenceOptions({className:names(0,'name'),subject:names(1,'name'),teacher:names(2,'fullName')});
    });
    return () => { active = false; };
  }, []);
  const [tab, setTab] = useState<string>('SUBMITTED');
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [selectedId, setSelectedId] = useState('');
  const [preview, setPreview] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportNotice, setExportNotice] = useState('');
  const visible = records.filter(r => reviewTabs.some(([key]) => key === recordText(r, 'status')));
  const examFor = (r: SchoolRecord) => exams.find(e => e.id === recordText(r, 'examinationId'));
  const field = (r: SchoolRecord, key: string) => recordText(r, key) || (examFor(r) ? recordText(examFor(r)!, key) : '');
  const teacher = (r: SchoolRecord) => field(r, 'submittedByName') || field(r, 'createdByName');
  const value = (r: SchoolRecord, key: string) => key === 'teacher' ? teacher(r) : field(r, key);
  const filterFields = [['academicYear','Academic year'],['period','Term'],['className','Class'],['subject','Subject'],['teacher','Teacher'],['examType','Exam type']];
  const optionsFor = (key: string) => {
    const years = reportContext?.academicYears ?? [];
    const configured = key === 'academicYear' ? years.map(y => y.name)
      : key === 'period' ? years.filter(y => !filters.academicYear || y.name === filters.academicYear).flatMap(y => y.periods.map(p => p.name))
      : referenceOptions[key] ?? [];
    const relevant = visible.filter(r => key !== 'period' || !filters.academicYear || value(r,'academicYear') === filters.academicYear);
    const examValues = key === 'teacher' ? [] : exams.filter(e => key !== 'period' || !filters.academicYear || recordText(e,'academicYear') === filters.academicYear).map(e => recordText(e,key));
    return [...new Set([...configured,...examValues,...relevant.map(r=>value(r,key))].filter(Boolean))].sort();
  };
  const scoped = visible.filter(r => filterFields.every(([key]) => !filters[key] || value(r,key) === filters[key]));
  const matching = scoped.filter(r => tab === 'ANALYTICS' ? recordText(r,'status') === 'PUBLISHED' : recordText(r,'status') === tab);
  const selected = matching.find(r => r.id === selectedId) || matching[0];
  const rows = selected ? parseResults(selected) : [];
  const snapshot = selected?.data.assessmentSnapshot;
  const weights = new Map<string, number>();
  if (Array.isArray(snapshot)) for (const item of snapshot) {
    const a = objectValue(item);
    if (typeof a.name === 'string' && typeof a.weight === 'number' && Number.isFinite(a.weight)) weights.set(a.name, a.weight);
  }
  const columns = [...new Set([...weights.keys(), ...rows.flatMap(r => Object.keys(r.scores))])];
  const passMark = selected?.data.passMarkSnapshot;
  const boundaries = selected?.data.gradeBoundariesSnapshot;
  const assessmentLabel = (name: string) => weights.has(name) ? `${name} (/${weights.get(name)})` : `${name} (weight not recorded)`;
  const statsRows = tab === 'ANALYTICS' ? matching.flatMap(parseResults) : rows;
  const scored = statsRows.filter(r => !r.absent && typeof r.score === 'number' && Number.isFinite(r.score));
  const scores = scored.map(r => r.score!);
  const rawRows = tab === 'ANALYTICS' ? matching.flatMap(r => Array.isArray(r.data.results) ? r.data.results.map(objectValue) : []) : selected && Array.isArray(selected.data.results) ? selected.data.results.map(objectValue) : [];
  const passRows = rawRows.filter(r => r.absent !== true && typeof r.passed === 'boolean' && typeof r.score === 'number');
  const metrics = [['Average',scores.length ? (scores.reduce((a,b)=>a+b,0)/scores.length).toFixed(1) : '—'],['Highest',scores.length ? Math.max(...scores) : '—'],['Lowest',scores.length ? Math.min(...scores) : '—'],['Pass rate',passRows.length ? (100*passRows.filter(r=>r.passed===true).length/passRows.length).toFixed(1)+'%' : '—'],['Absentees',statsRows.filter(r=>r.absent).length]];
  const status = selected ? recordText(selected,'status') : '';
  const reportHeaders = ['Admission No.', 'Student', ...columns.map(assessmentLabel), 'Total', 'Grade', 'Remark'];
  const reportRows = rows.map(r => [r.studentNumber, r.studentName, ...columns.map(c=>r.absent?'':r.scores[c]??''), r.absent?'Absent':r.score??'', r.grade??'', r.remark??'']);
  const profile = reportContext?.profile;
  const metadata = selected ? [['School',profile?.schoolName||'Not recorded'],['Status',status],['Class',field(selected,'className')],['Subject',field(selected,'subject')],['Teacher',teacher(selected)],['Staff ID',field(selected,'teacherStaffId')],['Academic year',field(selected,'academicYear')],['Term',field(selected,'period')],['Exam type',field(selected,'examType')],['Exam date',displayExamDate(field(selected,'date'))],['Invigilator',field(selected,'invigilator')],['Submitted',displayExamDate(field(selected,'submittedAt'),true)],['Pass mark',typeof passMark==='number'?String(passMark)+'%':'Not recorded'],['Reviewer comment',field(selected,'reviewerComment')]] : [];
  const exportReport = async (format: 'print'|'pdf'|'excel') => {
    if (!selected || exportBusy) return;
    setExportBusy(true); setExportNotice('');
    try {
      if (format === 'excel') {
        if (!window.desktopBridge) throw new Error('Desktop export is unavailable.');
        const workbook = createSchoolReportWorkbook([{ title: 'Examination Results Report',
          notes: metadata.map(([key, value]) => `${key}: ${value}`), columns: reportHeaders,
          rows: reportRows.map(row => row.map(value => value ?? '')) }]);
        const file = await window.desktopBridge.exportSpreadsheet(workbook, 'Yenkasa-examination-results.xml');
        setExportNotice(file ? `Excel spreadsheet saved to ${file}` : 'Excel export cancelled.');
      } else {
        if (!window.desktopBridge) throw new Error('Desktop printing is unavailable.');
        if (format === 'print') {
          const ok = await window.desktopBridge.print();
          setExportNotice(ok ? 'Print request completed.' : 'Printing cancelled or unavailable.');
        } else {
          const file = await window.desktopBridge.exportPdf('Yenkasa-examination-results.pdf','A4');
          setExportNotice(file ? 'PDF exported successfully.' : 'PDF export cancelled or unavailable.');
        }
      }
    } catch (e) { setExportNotice(e instanceof Error ? e.message : 'Report export failed.'); }
    finally { setExportBusy(false); }
  };
  return <div className="exam-review-dashboard">
    <div className="school-exam-review-actions" role="tablist" aria-label="Submission status">
      {reviewTabs.map(([key,label])=><button key={key} role="tab" aria-selected={tab===key} type="button" onClick={()=>{setTab(key);setSelectedId('');onComment('');setPreview(false);}}>{label}</button>)}
    </div>
    <div className="exam-review-metrics">{[['ALL','Total submissions'],...reviewTabs.filter(([key])=>key!=='ANALYTICS')].map(([key,label])=><article key={key}><span>{label}</span><strong>{scoped.filter(r=>key==='ALL'||recordText(r,'status')===key).length}</strong></article>)}</div>
    <div className="exam-review-filters">{filterFields.map(([key,label])=><label key={key}>{label}<select value={filters[key]||''} onChange={e=>{setFilters(old=>({...old,[key]:e.target.value,...(key==='academicYear'?{period:''}:{})}));setSelectedId('');onComment('');setPreview(false);}}><option value="">All</option>{optionsFor(key).map(v=><option key={v}>{v}</option>)}</select></label>)}</div>
    {tab !== 'ANALYTICS' && <div className="school-exam-review-table-wrap"><table className="school-exam-review-table"><thead><tr>{['Class','Subject','Teacher','Exam type','Exam date','Invigilator','Submitted on','Status','Actions'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{matching.map(r=><tr key={r.id} aria-selected={selected?.id===r.id}>{[field(r,'className'),field(r,'subject'),teacher(r),field(r,'examType'),displayExamDate(field(r,'date')),field(r,'invigilator'),displayExamDate(field(r,'submittedAt'),true),recordText(r,'status')].map((v,i)=><td key={i}>{v||'—'}</td>)}<td><button type="button" onClick={()=>{setSelectedId(r.id);onComment('');setPreview(true);}}>View Results</button></td></tr>)}{!matching.length&&<tr><td colSpan={9}>No matching submissions.</td></tr>}</tbody></table></div>}
    {selected && tab!=='ANALYTICS' && <div className="exam-review-details">
      <article><h3>Submission Details</h3>{selected.data.scoreCalculation !== 'ALLOCATED_MARKS_SUM_V1' && <p className="school-exam-review-alert error">Legacy calculation: verify marks before relying on these totals. Published results have not been changed.</p>}<dl>{[['Class',field(selected,'className')],['Subject',field(selected,'subject')],['Teacher',teacher(selected)],['Staff ID',field(selected,'teacherStaffId')],['Exam type',field(selected,'examType')],['Exam date',displayExamDate(field(selected,'date'))],['Invigilator',field(selected,'invigilator')],['Total students',String(rows.length)],['Submitted',displayExamDate(field(selected,'submittedAt'),true)]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v||'Not recorded'}</dd></div>)}</dl></article>
      <article><h3>Students’ Results</h3><div className="school-exam-review-table-wrap"><table className="school-exam-review-table"><thead><tr><th>Admission No.</th><th>Student</th>{columns.map(c=><th key={c}>{assessmentLabel(c)}</th>)}<th>Total</th><th>Grade</th><th>Remark</th></tr></thead><tbody>{rows.map(r=><tr key={r.studentNumber}><td>{r.studentNumber}</td><td>{r.studentName}</td>{columns.map(c=><td key={c}>{r.absent?'—':r.scores[c]??'—'}</td>)}<td>{r.absent?'Absent':r.score??'—'}</td><td>{r.grade||'—'}</td><td>{r.remark||'—'}</td></tr>)}</tbody></table></div></article>
    </div>}
    {selected && tab !== 'ANALYTICS' && <article className="exam-review-print">
      <h3>Assessment configuration at submission</h3>
      <p>Assessment weights: {weights.size ? [...weights].map(([name, weight]) => `${name}: ${weight}%`).join(' · ') : 'Not recorded'}</p>
      <p>Pass mark: {typeof passMark === 'number' && Number.isFinite(passMark) ? `${passMark}%` : 'Not recorded'}</p>
      <h4>Grading boundaries</h4>
      {Array.isArray(boundaries) && boundaries.length ? <div className="school-exam-review-table-wrap"><table className="school-exam-review-table"><thead><tr><th>Grade</th><th>Minimum (%)</th><th>Maximum (%)</th><th>Description</th></tr></thead><tbody>{boundaries.map((item,i)=>{const b=objectValue(item);return <tr key={i}><td>{String(b.grade ?? '—')}</td><td>{String(b.minimum ?? '—')}</td><td>{String(b.maximum ?? '—')}</td><td>{String(b.description ?? '—')}</td></tr>;})}</tbody></table></div> : <p>Not recorded</p>}
      <small>Scores are the saved assessment percentages; totals and grades are the saved server-calculated results.</small>
    </article>}
    <div className="exam-review-details"><article><h3>Performance Summary{tab==='ANALYTICS'?' (published results)':''}</h3><div className="exam-review-metrics">{metrics.map(([k,v])=><div key={k}><span>{k}</span><strong>{v}</strong></div>)}</div></article>
    {selected&&tab!=='ANALYTICS'&&<article><h3>Reviewer Comments</h3><p>{field(selected,'reviewerComment')}</p><textarea aria-label="Reviewer comments" value={comment} onChange={e=>onComment(e.target.value)} disabled={saving||!((status==='SUBMITTED'&&(canReview||canApprove))||(status==='APPROVED'&&canPublish))} placeholder="Comment required when returning results"/></article>}</div>
    {selected&&tab!=='ANALYTICS'&&<><div className="school-exam-review-actions"><button type="button" onClick={()=>setPreview(!preview)}>{preview?'Close preview':'Print Preview'}</button>{status==='SUBMITTED'&&canReview&&<button type="button" disabled={saving||!comment.trim()} onClick={()=>onTransition(selected,'RETURNED')}>Reject / Return for Correction</button>}{status==='SUBMITTED'&&canApprove&&<button type="button" disabled={saving} onClick={()=>onTransition(selected,'APPROVED')}>Approve Results</button>}{status==='APPROVED'&&canPublish&&<button type="button" disabled={saving} onClick={()=>onTransition(selected,'PUBLISHED')}>Publish Results</button>}</div>
    {preview && createPortal(<div className="exam-export-overlay" role="dialog" aria-modal="true" aria-label="Examination report print preview">
      <div className="exam-export-toolbar"><button type="button" disabled={exportBusy} onClick={()=>void exportReport('print')}>Print Report</button><button type="button" disabled={exportBusy} onClick={()=>void exportReport('pdf')}>Export PDF</button><button type="button" disabled={exportBusy} onClick={()=>void exportReport('excel')}>Export Excel</button><button type="button" disabled={exportBusy} onClick={()=>{setPreview(false);setExportNotice('');}}>Close Preview</button><span role="status">{exportNotice}</span></div>
      <article className="exam-export-document">
        <header>{profile?.logoRef&&<img src={profile.logoRef} alt="School logo"/>}<div><h2>{profile?.schoolName||'School name not recorded'}</h2><p>{[profile?.address,profile?.telephone,profile?.email].filter(Boolean).join(' · ')}</p><h3>Examination Results Report</h3><strong>{status === 'PUBLISHED' ? 'Published results' : status + ' — INTERNAL REVIEW COPY'}</strong></div></header>
        <dl>{metadata.filter(([k])=>k!=='School').map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v||'Not recorded'}</dd></div>)}</dl>
        <p>Assessment weights: {weights.size ? [...weights].map(([k,v])=>k+': '+v+'%').join(' · ') : 'Not recorded'}</p>
        <table><thead><tr>{reportHeaders.map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{reportRows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table>
        <h3>Performance summary</h3><p>{metrics.map(([k,v])=>k+': '+v).join(' · ')}</p>
        <h3>Grading boundaries</h3>{Array.isArray(boundaries)&&boundaries.length?<table><thead><tr><th>Grade</th><th>Minimum</th><th>Maximum</th><th>Description</th></tr></thead><tbody>{boundaries.map((item,i)=>{const b=objectValue(item);return <tr key={i}>{['grade','minimum','maximum','description'].map(k=><td key={k}>{String(b[k]??'—')}</td>)}</tr>;})}</tbody></table>:<p>Not recorded</p>}
      </article>
    </div>,document.body)}</>}
  </div>;
}
