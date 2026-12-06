import { useEffect, useMemo, useState } from 'react';
import { Check, Send, Undo2 } from 'lucide-react';
import {
  schoolRecordsApi,
  type SchoolRecord,
  type SchoolReportContext,
} from '../../renderer/api';
import { hasSchoolPermission, useSchoolAuth } from './school-auth';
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
    return {
      studentNumber: String(row.studentNumber ?? ''),
      studentName: String(row.studentName ?? ''),
      scores,
      absent: row.absent === true,
      score: row.score === null ? null : Number(row.score),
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
}: {
  mode?: ReviewMode;
  reportContext?: SchoolReportContext;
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
  const [submissions, setSubmissions] = useState<SchoolRecord[]>([]);
  const [examId, setExamId] = useState('');
  const [rows, setRows] = useState<ResultRow[]>([]);
  const [reviewComment, setReviewComment] = useState('');
  const [loading, setLoading] = useState(true);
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
    const requests = [
      schoolRecordsApi.list('examinations'),
      schoolRecordsApi.list('exam-results'),
      ...(mode === 'entry'
        ? [schoolRecordsApi.list('grading'), schoolRecordsApi.list('students')]
        : []),
      ...(mode === 'terminal' ? [schoolRecordsApi.list('attendance')] : []),
    ];
    void Promise.all(requests)
      .then((result) => {
        if (!active) return;
        const [examRecords, resultRecords] = result;
        setExams(examRecords);
        setSubmissions(resultRecords.filter(
          (record) => record.data.submissionType === 'EXAM_RESULTS_SUBMISSION',
        ));
        if (mode === 'entry') {
          const grading = result[2]?.[0]?.data.assessments;
          setAssessments(Array.isArray(grading)
            ? grading.flatMap((item) => {
                const assessment = objectValue(item);
                const name = String(assessment.name ?? '').trim();
                const weight = Number(assessment.weight);
                return name && Number.isFinite(weight)
                  ? [{ name, weight }]
                  : [];
              })
            : [],
          );
          if (result[3]) setStudents(result[3]);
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
  }, [mode]);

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
      examinationId: selectedExam.id,
      status,
      results: rows.map((row) => ({
        studentNumber: row.studentNumber,
        scores: row.scores,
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
          reviewerComment: status === 'RETURNED' ? reviewComment.trim() : '',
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
              ? 'Enter scores using the configured assessment weights, then submit them for review.'
              : 'View examination results that have been approved and published.'}
          </p>
        </div>
        <label>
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
            {exams.map((exam) => (
              <option key={exam.id} value={exam.id}>
                {recordText(exam, 'title')} · {recordText(exam, 'className')} · {recordText(exam, 'period')}
              </option>
            ))}
          </select>
        </label>
      </header>
      {error && <p className="school-exam-review-alert error" role="alert">{error}</p>}
      {message && <p className="school-exam-review-alert success" role="status">{message}</p>}
      {loading ? (
        <p>Loading examinations and saved results…</p>
      ) : !examId ? (
        <p className="school-exam-review-empty">No examinations are available for this account.</p>
      ) : mode === 'entry' ? (
        <>
          {!assessments.length && (
            <p className="school-exam-review-alert error">
              Configure assessment types and weights before entering results.
            </p>
          )}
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
                      {assessments.map((assessment) => (
                        <th key={assessment.name}>
                          {assessment.name} ({assessment.weight}%)
                        </th>
                      ))}
                      <th>Absent</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.studentNumber}>
                        <th scope="row">
                          {row.studentName}<small>{row.studentNumber}</small>
                        </th>
                        {assessments.map((assessment) => (
                          <td key={assessment.name}>
                            <input
                              aria-label={`${assessment.name} score for ${row.studentName}`}
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              disabled={row.absent}
                              value={row.scores[assessment.name] ?? ''}
                              onChange={(event) =>
                                changeScore(row.studentNumber, assessment.name, event.target.value)
                              }
                            />
                          </td>
                        ))}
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
                      <tr><td colSpan={assessments.length + 2}>No active students are enrolled in this class.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="school-exam-review-actions">
                <button type="button" disabled={saving || !rows.length} onClick={() => void saveDraft(false)}>
                  Save draft
                </button>
                <button type="button" disabled={saving || !rows.length || !canSubmit} onClick={() => void saveDraft(true)}>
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
        <div className="school-exam-review-table-wrap">
          <table className="school-exam-review-table">
            <thead>
              <tr><th>Student</th><th>Score</th><th>Grade</th><th>Remark</th></tr>
            </thead>
            <tbody>
              {publishedRows.map((row) => (
                <tr key={row.studentNumber}>
                  <th scope="row">{row.studentName}<small>{row.studentNumber}</small></th>
                  <td>{row.absent ? 'Absent' : row.score ?? '—'}</td>
                  <td>{row.grade || '—'}</td>
                  <td>{row.remark || '—'}</td>
                </tr>
              ))}
              {!publishedRows.length && (
                <tr><td colSpan={4}>No published results for this examination.</td></tr>
              )}
            </tbody>
          </table>
        </div>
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
