import { useEffect, useState } from 'react';
import { Pencil, Save, Search, Trash2 } from 'lucide-react';
import type { AcademicYear } from '@yenkasa/contracts';
import type { SchoolRecord } from '../../renderer/api';
import { schoolRecordsApi } from '../../renderer/api';
import { SchoolAttendanceRegister } from './SchoolAttendanceRegister';
import { SchoolExamReviewPage } from './SchoolExamReviewPage';

type ModuleName =
  | 'Dashboard'
  | 'Students'
  | 'Admissions'
  | 'Teachers & Staff'
  | 'School Fees'
  | 'Attendance'
  | 'Examinations'
  | 'Timetable'
  | 'Reports';
type FieldDef = {
  key: string;
  label: string;
  type?: string;
  options?: string[];
};
const configs: Record<string, { resource: string; fields: FieldDef[] }> = {
  Students: {
    resource: 'students',
    fields: [
      { key: 'studentNumber', label: 'Student Number' },
      { key: 'firstName', label: 'First Name' },
      { key: 'lastName', label: 'Last Name' },
      { key: 'className', label: 'Class' },
      { key: 'gender', label: 'Gender', options: ['Female', 'Male', 'Other'] },
      { key: 'dateOfBirth', label: 'Date of Birth', type: 'date' },
      { key: 'guardianName', label: 'Guardian Name' },
      { key: 'guardianPhone', label: 'Guardian Phone' },
      { key: 'admissionDate', label: 'Admission Date', type: 'date' },
    ],
  },
  Admissions: {
    resource: 'admissions',
    fields: [
      { key: 'applicantName', label: 'Applicant Name' },
      {
        key: 'level',
        label: 'Educational Level',
        options: [
          'CRECHE',
          'NURSERY',
          'KINDERGARTEN',
          'PRIMARY',
          'JUNIOR_HIGH',
          'SENIOR_HIGH',
        ],
      },
      { key: 'requestedClass', label: 'Requested Class' },
      { key: 'guardianName', label: 'Guardian Name' },
      { key: 'guardianPhone', label: 'Guardian Phone' },
      { key: 'applicationDate', label: 'Application Date', type: 'date' },
      {
        key: 'status',
        label: 'Status',
        options: ['PENDING', 'ACCEPTED', 'REJECTED'],
      },
    ],
  },
  'Teachers & Staff': {
    resource: 'teachers',
    fields: [
      { key: 'staffNumber', label: 'Staff Number' },
      { key: 'fullName', label: 'Full Name' },
      {
        key: 'role',
        label: 'Role',
        options: [
          'Headmaster',
          'Headmistress',
          'Assistant Head',
          'Teacher',
          'Administrator',
          'Accountant',
          'Secretary',
          'Librarian',
          'ICT Technician',
          'School Nurse',
          'Security Officer',
          'Cleaner',
          'Driver',
          'Cook',
          'Other',
        ],
      },
      { key: 'subject', label: 'Subject' },
      { key: 'phone', label: 'Telephone' },
      { key: 'email', label: 'Email', type: 'email' },
    ],
  },
  'School Fees': {
    resource: 'fees',
    fields: [
      { key: 'studentNumber', label: 'Student Number' },
      {
        key: 'feeName',
        label: 'Fee Name',
        options: [
          'Tuition Fee',
          'Admission Fee',
          'Registration Fee',
          'Examination Fee',
          'PTA Levy',
          'Development Levy',
          'ICT Fee',
          'Library Fee',
          'Sports Fee',
          'Feeding Fee',
          'Transportation Fee',
          'Boarding Fee',
          'Uniform Fee',
          'Textbooks Fee',
          'Exercise Books Fee',
          'Extra Classes Fee',
          'Graduation Fee',
          'Other Fees',
        ],
      },
      { key: 'amount', label: 'Amount', type: 'number' },
      { key: 'paidAmount', label: 'Amount Paid', type: 'number' },
      { key: 'dueDate', label: 'Due Date', type: 'date' },
      { key: 'paymentDate', label: 'Payment Date', type: 'date' },
      {
        key: 'paymentMethod',
        label: 'Payment Method',
        options: [
          'Cash',
          'Mobile Money',
          'Bank Transfer',
          'Cheque',
          'Card Payment',
        ],
      },
      { key: 'receiptNumber', label: 'Receipt Number' },
    ],
  },
  Attendance: {
    resource: 'attendance',
    fields: [
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'studentNumber', label: 'Student Number' },
      { key: 'className', label: 'Class' },
      {
        key: 'status',
        label: 'Status',
        options: ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'],
      },
      { key: 'notes', label: 'Notes' },
    ],
  },
  Examinations: {
    resource: 'examinations',
    fields: [
      { key: 'title', label: 'Examination Name' },
      { key: 'className', label: 'Class' },
      { key: 'subject', label: 'Subject' },
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'academicYear', label: 'Academic Year' },
      { key: 'period', label: 'Term / Semester' },
      { key: 'invigilator', label: 'Invigilator' },
    ],
  },
  Results: {
    resource: 'exam-results',
    fields: [
      { key: 'examName', label: 'Examination' },
      { key: 'studentNumber', label: 'Student Number' },
      { key: 'subject', label: 'Subject' },
      { key: 'score', label: 'Score (0–100)', type: 'number' },
      { key: 'grade', label: 'Grade' },
      { key: 'remark', label: 'Remark' },
    ],
  },
  Timetable: {
    resource: 'timetable',
    fields: [
      { key: 'className', label: 'Class' },
      { key: 'subject', label: 'Subject' },
      {
        key: 'weekday',
        label: 'Weekday',
        options: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      },
      { key: 'startTime', label: 'Start Time', type: 'time' },
      { key: 'endTime', label: 'End Time', type: 'time' },
      { key: 'teacher', label: 'Teacher' },
      { key: 'room', label: 'Room' },
    ],
  },
};
const dashboardResources = [
  'students',
  'admissions',
  'teachers',
  'fees',
  'attendance',
  'examinations',
  'exam-results',
  'timetable',
];

export function SchoolResourcePage({
  module,
  visibleResources = dashboardResources,
  permissions = [],
  isOwner = false,
  initialTab = 'exams',
  onOpenAssessment,
}: {
  module: ModuleName;
  visibleResources?: string[];
  permissions?: string[];
  isOwner?: boolean;
  initialTab?: 'exams' | 'results';
  onOpenAssessment?: () => void;
}) {
  const [records, setRecords] = useState<SchoolRecord[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [examYears, setExamYears] = useState<AcademicYear[]>([]);
  const [references, setReferences] = useState<Record<string, string[]>>({});
  const [loadingReferences, setLoadingReferences] = useState(true);
  const [tab, setTab] = useState<'exams' | 'results'>(initialTab);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<SchoolRecord | null>(null);
  const [refreshingReports, setRefreshingReports] = useState(false);
  const [reportsRefreshedAt, setReportsRefreshedAt] = useState<Date | null>(null);
  const [staffSearch, setStaffSearch] = useState('');
  const [lastAssignedStaffId, setLastAssignedStaffId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const selectedModule =
    module === 'Examinations' && tab === 'results' ? 'Results' : module;
  const config = configs[selectedModule];
  const title = selectedModule === 'Results' ? 'Examination Results' : module;
  const permissionResource =
    config?.resource === 'fees'
      ? 'school_fees'
      : config?.resource === 'exam-results'
        ? 'examinations'
        : config?.resource;
  const canPerform = (action: string) =>
    isOwner ||
    Boolean(
      permissionResource &&
      permissions.includes(`${permissionResource}_${action}`),
    );
  const canCreate = canPerform('create');
  const canEdit = canPerform('edit');
  const canDelete = canPerform('delete');
  const isStaffResource = config?.resource === 'teachers';
  const filteredRecords = isStaffResource && staffSearch.trim()
    ? records.filter((record) =>
        `${record.recordKey} ${JSON.stringify(record.data)}`
          .toLowerCase()
          .includes(staffSearch.trim().toLowerCase()),
      )
    : records;

  const load = async () => {
    setError('');
    if (module === 'Dashboard' || module === 'Reports') {
      if (module === 'Reports') setRefreshingReports(true);
      try {
        const pairs = await Promise.all(
          visibleResources.map(
            async (key) =>
              [key, (await schoolRecordsApi.list(key)).length] as const,
          ),
        );
        setCounts(Object.fromEntries(pairs));
        if (module === 'Reports' && visibleResources.includes('exam-results'))
          setRecords(await schoolRecordsApi.list('exam-results'));
        else setRecords([]);
        if (module === 'Reports') setReportsRefreshedAt(new Date());
      } catch (e) {
        setError(
          e instanceof Error ? e.message : 'Unable to load school information.',
        );
      } finally {
        if (module === 'Reports') setRefreshingReports(false);
      }
      return;
    }
    setLoadingReferences(true);
    try {
      const loaded = await schoolRecordsApi.list(config.resource);
      setRecords(loaded);
      if (selectedModule === 'Examinations') {
        const result = await schoolRecordsApi.examinationOptions();
        setExamYears(result.academicYears);
        setReferences({...result.options, academicYear: result.academicYears.map(y=>y.name)});
        const year = result.academicYears.find(y=>y.isActive);
        if (year) setDraft(old=>({...old, academicYear:old.academicYear || year.name, period:old.period || year.periods.find(p=>p.isCurrent)?.name || ''}));
        return;
      }
      const refs: Record<string, string[]> = {};
      const [students, classes, subjects, teachers, exams] = await Promise.all([
        ['School Fees', 'Attendance', 'Results'].includes(selectedModule)
          ? schoolRecordsApi.list('students')
          : Promise.resolve([]),
        [
          'Students',
          'Admissions',
          'Attendance',
          'Examinations',
          'Timetable',
        ].includes(selectedModule)
          ? schoolRecordsApi.list('classes')
          : Promise.resolve([]),
        ['Examinations', 'Timetable'].includes(selectedModule)
          ? schoolRecordsApi.list('subjects')
          : Promise.resolve([]),
        selectedModule === 'Timetable'
          ? schoolRecordsApi.list('teachers')
          : Promise.resolve([]),
        selectedModule === 'Results'
          ? schoolRecordsApi.list('examinations')
          : Promise.resolve([]),
      ]);
      if (['School Fees', 'Attendance', 'Results'].includes(selectedModule))
        refs.studentNumber = students.map((item) => item.recordKey);
      if (
        [
          'Students',
          'Admissions',
          'Attendance',
          'Examinations',
          'Timetable',
        ].includes(selectedModule)
      )
        refs.className = classes.map((item) => item.recordKey);
      if (['Examinations', 'Timetable'].includes(selectedModule))
        refs.subject = subjects.map((item) =>
          String(item.data.name ?? item.recordKey),
        );
      if (selectedModule === 'Timetable')
        refs.teacher = teachers.map((item) =>
          String(item.data.fullName ?? item.recordKey),
        );
      if (selectedModule === 'Results')
        refs.examName = exams.map((item) => item.recordKey);
      setReferences(refs);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Unable to load saved records.',
      );
    } finally {
      setLoadingReferences(false);
    }
  };
  useEffect(() => {
    if (module !== 'Attendance') void load();
  }, [module, selectedModule, visibleResources.join('|')]);
  const reset = () => {
    setDraft({});
    setEditing(null);
    setLastAssignedStaffId('');
  };
  const updateDraft = (key: string, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setLastAssignedStaffId('');
  };
  const submit = async () => {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const data = { ...draft };
      if (selectedModule === 'Examinations') {
        const year = examYears.find(y=>y.name===draft.academicYear);
        if (!year || !year.periods.some(p=>p.name===draft.period) || !draft.date || !['title','className','subject'].every(k=>references[k]?.includes(draft[k]))) throw new Error('Select valid examination, class, subject, academic year, term and date.');
        data.examType = draft.title;
      }
      if (isStaffResource && !editing) delete data.staffNumber;
      const payload = isStaffResource
        ? { data, ...(editing ? { recordKey: editing.recordKey } : {}) }
        : { data, recordKey: recordKey(config.resource, draft) };
      const result = editing
        ? await schoolRecordsApi.update(config.resource, editing.id, payload)
        : await schoolRecordsApi.create(config.resource, payload);
      setRecords((current) =>
        editing
          ? current.map((item) =>
              item.id === result.record.id ? result.record : item,
            )
          : [result.record, ...current],
      );
      reset();
      if (isStaffResource && !editing) {
        const staffId = String(result.record.data.staffNumber ?? result.record.recordKey);
        const provisional = result.record.data.staffIdStatus === 'PROVISIONAL';
        setLastAssignedStaffId(staffId);
        setMessage(
          provisional
            ? `Saved. Provisional Staff ID ${staffId} will be finalized when cloud synchronization is available.`
            : `Saved. Assigned Staff ID: ${staffId}.`,
        );
      } else {
        setMessage('Saved to local SQLite and queued for synchronization.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save this record.');
    } finally {
      setBusy(false);
    }
  };
  const deactivate = async (record: SchoolRecord) => {
    try {
      await schoolRecordsApi.deactivate(config.resource, record.id);
      setRecords((current) => current.filter((item) => item.id !== record.id));
      setMessage('Record deactivated; historical data is retained.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to deactivate record.');
    }
  };

  if (module === 'Attendance') return <SchoolAttendanceRegister canCreate={canCreate} canEdit={canEdit} />;
  if (module === 'Dashboard')
    return (
      <section className="school-module-page">
        <header>
          <h1>School Dashboard</h1>
          <p>
            Current operational overview from records you are permitted to view.
          </p>
        </header>
        <div className="school-metric-grid">
          {visibleResources.map((key) => (
            <article key={key}>
              <strong>{counts[key] ?? '—'}</strong>
              <span>{human(key)}</span>
            </article>
          ))}
        </div>
        <div className="school-module-panel">
          <h2>Offline-ready workspace</h2>
          <p>
            Changes are saved on this device and remain queued until cloud
            synchronization is available.
          </p>
          {error && (
            <p role="alert" className="school-config-error">
              {error}
            </p>
          )}
        </div>
      </section>
    );
  if (module === 'Examinations' && tab === 'results')
    return (
      <section className="school-module-page">
        <header>
          <h1>Examinations</h1>
          <p>Manage examination schedules and enter student results.</p>
        </header>
        <div className="school-resource-tabs" role="tablist" aria-label="Examination sections">
          <button type="button" role="tab" aria-selected={false} onClick={() => setTab('exams')}>
            Examinations
          </button>
          <button type="button" role="tab" aria-selected="true" className="active">
            Results
          </button>
        </div>
        <SchoolExamReviewPage mode="entry" onOpenAssessment={onOpenAssessment} />
      </section>
    );
  if (module === 'Reports')
    return (
      <section className="school-module-page">
        <header>
          <h1>Reports</h1>
          <p>Summary counts and recorded examination results.</p>
          <button className="compact-outline" type="button" disabled={refreshingReports} onClick={() => void load()}>
            {refreshingReports ? 'Refreshing reports…' : 'Refresh reports'}
          </button>
          {reportsRefreshedAt && (
            <p role="status">Last refreshed at {reportsRefreshedAt.toLocaleTimeString()}</p>
          )}
        </header>
        <div className="school-metric-grid">
          {visibleResources.map((key) => (
            <article key={key}>
              <strong>{counts[key] ?? 0}</strong>
              <span>{human(key)}</span>
            </article>
          ))}
        </div>
        {visibleResources.includes('exam-results') && (
          <RecordsTable records={records} fields={configs.Results.fields} />
        )}
        <Notice error={error} message={message} />
      </section>
    );
  if (loadingReferences)
    return (
      <section className="school-module-page">
        <p>Loading saved school records…</p>
      </section>
    );

  return (
    <section className="school-module-page">
      <header>
        <h1>{module}</h1>
        <p>
          {module === 'Examinations'
            ? 'Manage examination schedules and enter student results.'
            : 'Create, update and review records stored for this school.'}
        </p>
      </header>
      {module === 'Examinations' && (
        <div className="school-resource-tabs">
          <button
            className={tab === 'exams' ? 'active' : ''}
            onClick={() => {
              setTab('exams');
              reset();
            }}
          >
            Examinations
          </button>
          <button
            className={tab === 'results' ? 'active' : ''}
            onClick={() => {
              setTab('results');
              reset();
            }}
          >
            Results
          </button>
        </div>
      )}
      {(canCreate || (editing && canEdit)) && (
        <div className="school-module-panel">
          <h2>{editing ? `Edit ${title} record` : `Add ${title} record`}</h2>
          <div className="school-resource-form">
            {config.fields.map((field) => {
              const options = selectedModule === 'Examinations' && field.key !== 'date'
                ? (field.key === 'period' ? examYears.find(y=>y.name===draft.academicYear)?.periods.map(p=>p.name) ?? [] : references[field.key] ?? [])
                : field.options ?? references[field.key];
                      const isStaffIdField = isStaffResource && field.key === 'staffNumber';
              return (
                <label key={field.key} className="school-config-field">
                  <span>{field.label}</span>
                  {options ? (
                    <select
                      value={draft[field.key] ?? ''}
                      onChange={(e) =>
                        setDraft((v) => ({ ...v, [field.key]: e.target.value, ...(selectedModule==='Examinations' && field.key==='academicYear'?{period:''}:{}) }))
                      }
                    >
                      <option value="">Select…</option>
                      {options.map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.type ?? 'text'}
                      value={
                        isStaffIdField
                          ? editing
                            ? String(editing.data.staffNumber ?? editing.recordKey)
                            : lastAssignedStaffId || 'Automatically Generated'
                          : draft[field.key] ?? ''
                      }
                      readOnly={isStaffIdField}
                      onChange={(e) => updateDraft(field.key, e.target.value)}
                    />
                  )}
                  {isStaffIdField && !editing && !lastAssignedStaffId && (
                    <small>The backend assigns this ID when the staff record is saved.</small>
                  )}
                </label>
              );
            })}
          </div>
          <div className="school-config-actions">
            <button
              className="school-primary-button"
              type="button"
              disabled={busy}
              onClick={() => void submit()}
            >
              <Save size={16} />
              {busy ? 'Saving…' : editing ? 'Save Changes' : `Add ${title}`}
            </button>
            {editing && (
              <button className="school-outline-button" onClick={reset}>
                Cancel
              </button>
            )}
          </div>
          <Notice error={error} message={message} />
        </div>
      )}
      <div className="school-module-panel">
        <h2>Saved records ({filteredRecords.length})</h2>
        {isStaffResource && (
          <label className="school-staff-search">
            <Search size={17} />
            <input
              aria-label="Search staff by name or Staff ID"
              placeholder="Search by name or Staff ID"
              value={staffSearch}
              onChange={(event) => setStaffSearch(event.target.value)}
            />
          </label>
        )}
        <RecordsTable
          records={filteredRecords}
          fields={config.fields}
          onEdit={
            canEdit
              ? (record) => {
                  setEditing(record);
                  setDraft(
                    Object.fromEntries(
                      config.fields.map((field) => [
                        field.key,
                        String(record.data[field.key] ?? ''),
                      ]),
                    ),
                  );
                }
              : undefined
          }
          onDeactivate={
            canDelete ? (record) => void deactivate(record) : undefined
          }
        />
      </div>
    </section>
  );
}

function RecordsTable({
  records,
  fields,
  onEdit,
  onDeactivate,
}: {
  records: SchoolRecord[];
  fields: FieldDef[];
  onEdit?: (record: SchoolRecord) => void;
  onDeactivate?: (record: SchoolRecord) => void;
}) {
  const hasActions = Boolean(onEdit || onDeactivate);
  return (
    <div className="school-resource-table-wrap">
      <table className="school-resource-table">
        <thead>
          <tr>
            {fields.slice(0, 5).map((field) => (
              <th key={field.key}>{field.label}</th>
            ))}
            {hasActions && <th>Actions</th>}
          </tr>
        </thead>
        <tbody>
          {records.map((record) => (
            <tr key={record.id}>
              {fields.slice(0, 5).map((field) => (
                <td key={field.key}>{String(record.data[field.key] ?? '—')}</td>
              ))}
              {hasActions && (
                <td>
                  {onEdit && (
                    <button
                      aria-label="Edit record"
                      onClick={() => onEdit(record)}
                    >
                      <Pencil size={15} />
                    </button>
                  )}
                  {onDeactivate && (
                    <button
                      aria-label="Deactivate record"
                      onClick={() => onDeactivate(record)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
          {!records.length && (
            <tr>
              <td
                colSpan={fields.length + (hasActions ? 1 : 0)}
                className="school-empty-row"
              >
                No saved records.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
function Notice({ error, message }: { error: string; message: string }) {
  return (
    <>
      {error && (
        <p role="alert" className="school-config-error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="school-config-success">
          {message}
        </p>
      )}
    </>
  );
}
function human(value: string) {
  return value
    .replaceAll('-', ' ')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (v) => v.toUpperCase());
}
function recordKey(resource: string, draft: Record<string, string>) {
  if (resource === 'examinations') return JSON.stringify([draft.title,draft.className,draft.subject,draft.academicYear,draft.period,draft.date]);
  if (resource === 'attendance') return `${draft.date}:${draft.studentNumber}`;
  if (resource === 'exam-results')
    return `${draft.examName}:${draft.subject}:${draft.studentNumber}`;
  if (resource === 'fees')
    return `${draft.studentNumber}:${draft.feeName}:${draft.paymentDate || draft.dueDate}`;
  return (
    (
      {
        students: draft.studentNumber,
        teachers: draft.staffNumber,
        examinations: draft.title,
        subjects: draft.code,
        classes: draft.name,
      } as Record<string, string>
    )[resource] || ''
  );
}
