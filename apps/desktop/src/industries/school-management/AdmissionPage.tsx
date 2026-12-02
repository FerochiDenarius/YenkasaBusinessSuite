import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  Image,
  Save,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import './admission-page.css';
import {
  academicYearsApi,
  schoolAdmissionsApi,
  schoolRecordsApi,
  schoolSetupApi,
  type SchoolRecord,
} from '../../renderer/api';
import { GHANA_REGIONS, getDistricts } from './ghanaLocations';

type AdmissionData = Record<string, unknown> & {
  status: 'DRAFT' | 'COMPLETED';
  fullName: string;
  gender: string;
  dateOfBirth: string;
  nationality: string;
  religion: string;
  studentPhone: string;
  photo?: Attachment;
  residentialAddress: string;
  region: string;
  district: string;
  town: string;
  ghanaPostGps: string;
  studentNumber: string;
  admissionDate: string;
  academicYearId: string;
  academicYear: string;
  termId: string;
  term: string;
  className: string;
  stream: string;
  admissionType: string;
  previousSchool: string;
  residenceStatus: string;
  contacts: Contact[];
  documents: AdmissionDocument[];
};
type Contact = {
  id: string;
  type: 'Father' | 'Mother' | 'Guardian';
  fullName: string;
  relationship: string;
  occupation: string;
  phone: string;
  alternativePhone: string;
  address: string;
  emergency: boolean;
  primary: boolean;
};
type Attachment = { name: string; type: string; size: number; dataUrl: string };
type AdmissionDocument = Attachment & { id: string; category: string };

const steps = [
  'Student Details',
  'Admission Details',
  'Parent / Guardian',
  'Documents',
  'Review & Submit',
];
const requiredDocuments = ['Birth Certificate', 'Student Passport Photograph'];
const emptyContact = (type: Contact['type']): Contact => ({
  id: crypto.randomUUID(),
  type,
  fullName: '',
  relationship: type,
  occupation: '',
  phone: '',
  alternativePhone: '',
  address: '',
  emergency: false,
  primary: false,
});
const emptyAdmission = (): AdmissionData => ({
  status: 'DRAFT',
  fullName: '',
  gender: '',
  dateOfBirth: '',
  nationality: 'Ghanaian',
  religion: '',
  studentPhone: '',
  residentialAddress: '',
  region: '',
  district: '',
  town: '',
  ghanaPostGps: '',
  studentNumber: '',
  admissionDate: new Date().toISOString().slice(0, 10),
  academicYearId: '',
  academicYear: '',
  termId: '',
  term: '',
  className: '',
  stream: '',
  admissionType: 'New Admission',
  previousSchool: '',
  residenceStatus: 'Day',
  contacts: [emptyContact('Father')],
  documents: [],
});

export function AdmissionPage() {
  const [step, setStep] = useState(0);
  const [data, setData] = useState<AdmissionData>(emptyAdmission);
  const [record, setRecord] = useState<SchoolRecord | null>(null);
  const [drafts, setDrafts] = useState<SchoolRecord[]>([]);
  const [classes, setClasses] = useState<SchoolRecord[]>([]);
  const [years, setYears] = useState<any[]>([]);
  const [schoolName, setSchoolName] = useState('School Name');
  const [schoolLogo, setSchoolLogo] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const photoInput = useRef<HTMLInputElement>(null);
  const documentInput = useRef<HTMLInputElement>(null);
  const [documentCategory, setDocumentCategory] = useState('Birth Certificate');
  const age = useMemo(() => calculateAge(data.dateOfBirth), [data.dateOfBirth]);
  useEffect(() => {
    void load();
  }, []);
  async function load() {
    try {
      const [admissions, classRows, setup, academic] = await Promise.all([
        schoolRecordsApi.list('admissions'),
        schoolRecordsApi.list('classes'),
        schoolSetupApi.get(),
        academicYearsApi.list(),
      ]);
      setDrafts(admissions.filter((x) => x.data.status !== 'COMPLETED'));
      setClasses(classRows);
      setSchoolName(String(setup.profile?.schoolName || 'School Name'));
      setSchoolLogo(String(setup.profile?.logoRef || ''));
      setYears(academic.academicYears);
      const nextNumber = await schoolAdmissionsApi.nextStudentNumber();
      const year = academic.academicYears.find(
        (x) => x.id === academic.activeAcademicYearId,
      );
      const term = year?.periods?.find(
        (x: any) => x.id === academic.activeAcademicPeriodId,
      );
      setData((v) => ({
        ...v,
        studentNumber: v.studentNumber || nextNumber.studentNumber,
        academicYearId: year?.id || '',
        academicYear: year?.name || '',
        termId: term?.id || '',
        term: term?.name || '',
      }));
    } catch (e) {
      setError(messageOf(e));
    }
  }
  const set = (key: keyof AdmissionData, value: unknown) =>
    setData((v) => ({ ...v, [key]: value }));
  const completeness = [
    Boolean(
      data.fullName &&
      data.gender &&
      data.dateOfBirth &&
      data.residentialAddress &&
      data.region &&
      data.district &&
      data.town &&
      data.photo,
    ),
    Boolean(
      data.studentNumber &&
      data.admissionDate &&
      data.academicYearId &&
      data.termId &&
      data.className,
    ),
    data.contacts.some((c) => c.fullName && c.phone),
    requiredDocuments.every((category) =>
      data.documents.some((d) => d.category === category),
    ),
    false,
  ];
  completeness[4] = completeness.slice(0, 4).every(Boolean);
  const validateStep = (index: number) => {
    const failures = [
      !completeness[0] &&
        'Complete all required student details and add a photograph.',
      !completeness[1] && 'Complete the required admission details.',
      !completeness[2] &&
        'Add at least one parent or guardian with a phone number.',
      !completeness[3] && 'Upload all compulsory documents.',
    ];
    const failure = failures[index];
    if (failure) {
      setError(String(failure));
      return false;
    }
    setError('');
    return true;
  };
  async function saveDraft() {
    setBusy(true);
    setError('');
    try {
      const payload = {
        recordKey: record?.recordKey || undefined,
        data: {
          ...data,
          status: 'DRAFT',
          applicantName: data.fullName || 'Unfinished admission',
          level: 'PENDING',
          guardianName:
            data.contacts.find((c) => c.primary)?.fullName ||
            data.contacts[0]?.fullName ||
            'Pending',
        },
      };
      const result = record
        ? await schoolRecordsApi.update('admissions', record.id, payload)
        : await schoolRecordsApi.create('admissions', payload);
      setRecord(result.record);
      setMessage('Draft saved locally and queued for secure synchronization.');
      await load();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (!completeness[4]) {
      setError('Complete every required step before submitting.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const names = data.fullName.trim().split(/\s+/);
      const student = {
        ...data,
        firstName: names[0],
        lastName: names.slice(1).join(' ') || names[0],
        guardianName:
          data.contacts.find((c) => c.primary)?.fullName ||
          data.contacts[0].fullName,
        guardianPhone:
          data.contacts.find((c) => c.primary)?.phone || data.contacts[0].phone,
        status: 'ACTIVE',
      };
      await schoolAdmissionsApi.complete({
        draftId: record?.id,
        data: student,
      });
      setMessage(
        `Admission completed. ${data.studentNumber} is now available on the Students page.`,
      );
      setRecord(null);
      setData(emptyAdmission());
      setStep(0);
      await load();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }
  function resume(row: SchoolRecord) {
    setRecord(row);
    setData({ ...emptyAdmission(), ...row.data } as AdmissionData);
    setStep(0);
    setMessage('Draft restored.');
  }
  async function addFile(file: File, category?: string) {
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) {
      setError('Only PDF, JPG and PNG files are allowed.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Each file must be 5 MB or smaller.');
      return;
    }
    const attachment = await readFile(file);
    if (category)
      set('documents', [
        ...data.documents.filter((d) => d.category !== category),
        { ...attachment, id: crypto.randomUUID(), category },
      ]);
    else set('photo', attachment);
    setError('');
  }
  return (
    <section className="admission-page">
      <header className="admission-heading">
        <button type="button" onClick={() => history.back()} aria-label="Back">
          <ArrowLeft />
        </button>
        <div className="admission-school-mark">
          {schoolLogo ? <img src={schoolLogo} /> : <UserRound />}
        </div>
        <div>
          <h1>New Admission</h1>
          <p>Admit and register a new student into {schoolName}.</p>
        </div>
      </header>
      {drafts.length > 0 && !record && (
        <div className="admission-drafts">
          <strong>Saved drafts</strong>
          {drafts.slice(0, 4).map((row) => (
            <button key={row.id} onClick={() => resume(row)}>
              {String(row.data.fullName || row.data.applicantName)}{' '}
              <small>{row.updatedAt.slice(0, 10)}</small>
            </button>
          ))}
        </div>
      )}
      <nav className="admission-steps">
        {steps.map((label, index) => (
          <button
            key={label}
            className={
              index === step ? 'active' : completeness[index] ? 'complete' : ''
            }
            onClick={() => {
              if (index < step || validateStep(step)) setStep(index);
            }}
          >
            <span>
              {completeness[index] && index !== step ? (
                <Check size={16} />
              ) : (
                index + 1
              )}
            </span>
            <b>{label}</b>
          </button>
        ))}
      </nav>
      <div className="admission-layout">
        <main className="admission-card">
          {step === 0 && <StudentStep data={data} age={age} set={set} />}{' '}
          {step === 1 && (
            <AdmissionStep
              data={data}
              set={set}
              classes={classes}
              years={years}
            />
          )}{' '}
          {step === 2 && <ContactsStep data={data} set={set} />}{' '}
          {step === 3 && (
            <DocumentsStep
              data={data}
              set={set}
              category={documentCategory}
              setCategory={setDocumentCategory}
              inputRef={documentInput}
              addFile={addFile}
            />
          )}{' '}
          {step === 4 && <Review data={data} age={age} />}
        </main>
        <aside className="admission-side">
          <section>
            <h2>{step === 0 ? 'Student Photograph' : 'Admission Checklist'}</h2>
            {step === 0 ? (
              <>
                <div className="student-photo">
                  {data.photo ? (
                    <img src={data.photo.dataUrl} />
                  ) : (
                    <Image size={52} />
                  )}
                </div>
                <input
                  ref={photoInput}
                  hidden
                  type="file"
                  accept="image/jpeg,image/png"
                  onChange={(e) =>
                    e.target.files?.[0] && void addFile(e.target.files[0])
                  }
                />
                <div className="photo-actions">
                  <button onClick={() => photoInput.current?.click()}>
                    <Upload size={15} />
                    {data.photo ? 'Change' : 'Upload'} Photo
                  </button>
                  {data.photo && (
                    <button onClick={() => set('photo', undefined)}>
                      <Trash2 size={15} />
                      Remove
                    </button>
                  )}
                </div>
              </>
            ) : (
              <Checklist values={completeness} />
            )}
          </section>
          {step === 0 && (
            <section>
              <h2>Admission Checklist</h2>
              <Checklist values={completeness} />
            </section>
          )}
        </aside>
      </div>
      {(error || message) && (
        <p
          className={error ? 'admission-error' : 'admission-success'}
          role={error ? 'alert' : 'status'}
        >
          {error || message}
        </p>
      )}
      <footer className="admission-actions">
        <button
          className="cancel"
          onClick={() => {
            setData(emptyAdmission());
            setRecord(null);
            setStep(0);
          }}
        >
          Cancel
        </button>
        <span />
        <button onClick={() => void saveDraft()} disabled={busy}>
          <Save size={16} />
          {busy ? 'Saving…' : 'Save as Draft'}
        </button>
        {step > 0 && (
          <button onClick={() => setStep((v) => v - 1)}>
            <ArrowLeft size={16} />
            Previous
          </button>
        )}
        {step < 4 ? (
          <button
            className="primary"
            onClick={() => validateStep(step) && setStep((v) => v + 1)}
          >
            Next: {steps[step + 1]}
            <ArrowRight size={16} />
          </button>
        ) : (
          <button
            className="primary"
            disabled={busy}
            onClick={() => void submit()}
          >
            <Check size={16} />
            Submit Admission
          </button>
        )}
      </footer>
    </section>
  );
}

function StudentStep({ data, age, set }: any) {
  return (
    <>
      <Section title="Personal Information">
        <Grid>
          <Field label="Full Name" required>
            <input
              value={data.fullName}
              onChange={(e) => set('fullName', e.target.value)}
            />
          </Field>
          <Field label="Gender" required>
            <select
              value={data.gender}
              onChange={(e) => set('gender', e.target.value)}
            >
              <option value="">Select…</option>
              <option>Female</option>
              <option>Male</option>
              <option>Other</option>
            </select>
          </Field>
          <Field label="Date of Birth" required>
            <input
              type="date"
              max={new Date().toISOString().slice(0, 10)}
              value={data.dateOfBirth}
              onChange={(e) => set('dateOfBirth', e.target.value)}
            />
          </Field>
          <Field label="Age">
            <input readOnly value={age || ''} />
          </Field>
          <Field label="Nationality" required>
  <select
    value={data.nationality}
    onChange={(e) => set('nationality', e.target.value)}
  >
    <option value="">Select nationality</option>
    <option>Ghanaian</option>
    <option>Nigerian</option>
    <option>Togolese</option>
    <option>Ivorian</option>
    <option>Burkinabe</option>
    <option>Beninese</option>
    <option>Liberian</option>
    <option>Sierra Leonean</option>
    <option>Senegalese</option>
    <option>Guinean</option>
    <option>Malian</option>
    <option>Other</option>
  </select>

  {data.nationality === 'Other' && (
    <input
      placeholder="Specify nationality"
      value={String(data.otherNationality || '')}
      onChange={(e) =>
        set('otherNationality', e.target.value)
      }
    />
  )}
</Field>
        <Field label="Religion (optional)">
  <select
    value={data.religion}
    onChange={(e) => set('religion', e.target.value)}
  >
    <option value="">Select religion</option>
    <option>Christianity</option>
    <option>Islam</option>
    <option>Traditional Religion</option>
    <option>Other</option>
    <option>None</option>
    <option>Prefer not to disclose</option>
  </select>
</Field>
          <Field label="Student Phone (optional)">
            <input
              value={data.studentPhone}
              onChange={(e) => set('studentPhone', e.target.value)}
            />
          </Field>
        </Grid>
      </Section>
      <Section title="Residential Address">
        <Grid>
          <Field label="Residential Address" required wide>
            <input
              value={data.residentialAddress}
              onChange={(e) => set('residentialAddress', e.target.value)}
            />
          </Field>
          <Field label="Region" required>
            <select
              value={data.region}
              onChange={(e) => {
                set('region', e.target.value);
                set('district', '');
              }}
            >
              <option value="">Select region</option>
              {GHANA_REGIONS.map((region) => (
                <option key={region} value={region}>
                  {region}
                </option>
              ))}
            </select>
          </Field>
          <Field label="District" required>
            <select
              value={data.district}
              disabled={!data.region}
              onChange={(e) => set('district', e.target.value)}
            >
              <option value="">Select district</option>
              {getDistricts(data.region).map((district) => (
                <option key={district} value={district}>
                  {district}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Town / Community" required>
            <input
              value={data.town}
              onChange={(e) => set('town', e.target.value)}
            />
          </Field>
          <Field label="GhanaPost GPS (optional)">
            <input
              value={data.ghanaPostGps}
              onChange={(e) => set('ghanaPostGps', e.target.value)}
            />
          </Field>
        </Grid>
      </Section>
    </>
  );
}
function AdmissionStep({ data, set, classes, years }: any) {
  const year = years.find((x: any) => x.id === data.academicYearId);
  return (
    <Section title="Admission Information">
      <Grid>
        <Field label="Student ID" required>
          <input readOnly value={data.studentNumber} />
        </Field>
        <Field label="Admission Date" required>
          <input
            type="date"
            value={data.admissionDate}
            onChange={(e) => set('admissionDate', e.target.value)}
          />
        </Field>
        <Field label="Academic Year" required>
          <select
            value={data.academicYearId}
            onChange={(e) => {
              const y = years.find((x: any) => x.id === e.target.value);
              set('academicYearId', e.target.value);
              set('academicYear', y?.name || '');
              set('termId', '');
              set('term', '');
            }}
          >
            <option value="">Select…</option>
            {years.map((y: any) => (
              <option value={y.id} key={y.id}>
                {y.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Term" required>
          <select
            value={data.termId}
            onChange={(e) => {
              const t = year?.periods?.find(
                (x: any) => x.id === e.target.value,
              );
              set('termId', e.target.value);
              set('term', t?.name || '');
            }}
          >
            <option value="">Select…</option>
            {year?.periods?.map((t: any) => (
              <option value={t.id} key={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Class / Form" required>
          <select
            value={data.className}
            onChange={(e) => set('className', e.target.value)}
          >
            <option value="">Select…</option>
            {classes.map((c: SchoolRecord) => (
              <option key={c.id}>{c.recordKey}</option>
            ))}
          </select>
        </Field>
        <Field label="Stream (where applicable)">
          <input
            value={data.stream}
            onChange={(e) => set('stream', e.target.value)}
          />
        </Field>
        <Field label="Admission Type">
          <select
            value={data.admissionType}
            onChange={(e) => set('admissionType', e.target.value)}
          >
            <option>New Admission</option>
            <option>Transfer</option>
          </select>
        </Field>
        {data.admissionType === 'Transfer' && (
          <Field label="Previous School" required>
            <input
              value={data.previousSchool}
              onChange={(e) => set('previousSchool', e.target.value)}
            />
          </Field>
        )}
        <Field label="Day / Boarding">
          <select
            value={data.residenceStatus}
            onChange={(e) => set('residenceStatus', e.target.value)}
          >
            <option>Day</option>
            <option>Boarding</option>
          </select>
        </Field>
      </Grid>
    </Section>
  );
}
function ContactsStep({ data, set }: any) {
  const update = (id: string, key: string, value: unknown) =>
    set(
      'contacts',
      data.contacts.map((c: Contact) =>
        c.id === id
          ? { ...c, [key]: value }
          : key === 'primary' && value
            ? { ...c, primary: false }
            : c,
      ),
    );
  return (
    <>
      <div className="contact-toolbar">
        <p>
          At least one parent or guardian with a valid phone number is required.
        </p>
        <div>
          {(['Father', 'Mother', 'Guardian'] as const).map((type) => (
            <button
              onClick={() =>
                set('contacts', [...data.contacts, emptyContact(type)])
              }
            >
              + {type}
            </button>
          ))}
        </div>
      </div>
      {data.contacts.map((c: Contact, index: number) => (
        <Section key={c.id} title={`${c.type} Details`}>
          <Grid>
            <Field label="Full Name" required>
              <input
                value={c.fullName}
                onChange={(e) => update(c.id, 'fullName', e.target.value)}
              />
            </Field>
            <Field label="Relationship">
              <input
                value={c.relationship}
                onChange={(e) => update(c.id, 'relationship', e.target.value)}
              />
            </Field>
            <Field label="Occupation">
              <input
                value={c.occupation}
                onChange={(e) => update(c.id, 'occupation', e.target.value)}
              />
            </Field>
            <Field label="Phone Number" required>
              <input
                type="tel"
                value={c.phone}
                onChange={(e) => update(c.id, 'phone', e.target.value)}
              />
            </Field>
            <Field label="Alternative Phone">
              <input
                type="tel"
                value={c.alternativePhone}
                onChange={(e) =>
                  update(c.id, 'alternativePhone', e.target.value)
                }
              />
            </Field>
            <Field label="Residential Address" wide>
              <input
                value={c.address}
                onChange={(e) => update(c.id, 'address', e.target.value)}
              />
            </Field>
          </Grid>
          <div className="contact-flags">
            <label>
              <input
                type="checkbox"
                checked={c.primary}
                onChange={(e) => update(c.id, 'primary', e.target.checked)}
              />
              Primary contact
            </label>
            <label>
              <input
                type="checkbox"
                checked={c.emergency}
                onChange={(e) => update(c.id, 'emergency', e.target.checked)}
              />
              Emergency contact
            </label>
            {data.contacts.length > 1 && (
              <button
                onClick={() =>
                  set(
                    'contacts',
                    data.contacts.filter((x: Contact) => x.id !== c.id),
                  )
                }
              >
                <Trash2 size={14} />
                Remove
              </button>
            )}
          </div>
        </Section>
      ))}
    </>
  );
}
function DocumentsStep({
  data,
  set,
  category,
  setCategory,
  inputRef,
  addFile,
}: any) {
  const categories = [
    'Birth Certificate',
    'Student Passport Photograph',
    'Previous School Report',
    'Transfer Letter',
    'Other Supporting Document',
  ];
  return (
    <Section title="Student Documents">
      <p className="section-help">
        PDF, JPG and PNG files up to 5 MB. Compulsory documents are marked
        required.
      </p>
      <div className="document-upload">
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
              {requiredDocuments.includes(c) ? ' (Required)' : ''}
            </option>
          ))}
        </select>
        <input
          ref={inputRef}
          hidden
          type="file"
          accept="application/pdf,image/jpeg,image/png"
          onChange={(e) =>
            e.target.files?.[0] && void addFile(e.target.files[0], category)
          }
        />
        <button onClick={() => inputRef.current?.click()}>
          <Upload size={16} />
          Choose File
        </button>
      </div>
      <div className="document-list">
        {data.documents.map((d: AdmissionDocument) => (
          <article key={d.id}>
            {d.type.startsWith('image/') ? (
              <img src={d.dataUrl} />
            ) : (
              <FileText />
            )}
            <div>
              <strong>{d.category}</strong>
              <small>
                {d.name} · {Math.ceil(d.size / 1024)} KB
              </small>
            </div>
            <a href={d.dataUrl} target="_blank">
              Preview
            </a>
            <button
              onClick={() =>
                set(
                  'documents',
                  data.documents.filter(
                    (x: AdmissionDocument) => x.id !== d.id,
                  ),
                )
              }
            >
              <Trash2 size={15} />
            </button>
          </article>
        ))}
      </div>
    </Section>
  );
}
function Review({ data, age }: any) {
  return (
    <>
      <Section title="Student Details">
        <ReviewGrid
          rows={[
            ['Full name', data.fullName],
            ['Gender', data.gender],
            ['Date of birth', `${data.dateOfBirth} (Age ${age})`],
            [
              'Address',
              `${data.residentialAddress}, ${data.town}, ${data.district}, ${data.region}`,
            ],
          ]}
        />
      </Section>
      <Section title="Admission Details">
        <ReviewGrid
          rows={[
            ['Student ID', data.studentNumber],
            [
              'Class / Stream',
              `${data.className}${data.stream ? ' / ' + data.stream : ''}`,
            ],
            ['Academic period', `${data.academicYear} · ${data.term}`],
            ['Admission type', data.admissionType],
          ]}
        />
      </Section>
      <Section title="Parents / Guardians">
        <ReviewGrid
          rows={data.contacts.map((c: Contact) => [
            c.type,
            `${c.fullName} · ${c.phone}${c.primary ? ' · Primary' : ''}`,
          ])}
        />
      </Section>
      <Section title="Documents">
        <ReviewGrid
          rows={data.documents.map((d: AdmissionDocument) => [
            d.category,
            d.name,
          ])}
        />
      </Section>
    </>
  );
}
function Checklist({ values }: { values: boolean[] }) {
  return (
    <ul className="admission-checklist">
      {steps.map((s, i) => (
        <li key={s} className={values[i] ? 'done' : ''}>
          <span>{values[i] && <Check size={14} />}</span>
          {s}
          {i === 4 ? ' ready' : ''}
        </li>
      ))}
    </ul>
  );
}
function Section({ title, children }: { title: string; children: any }) {
  return (
    <section className="admission-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
function Grid({ children }: { children: any }) {
  return <div className="admission-grid">{children}</div>;
}
function Field({
  label,
  required,
  wide,
  children,
}: {
  label: string;
  required?: boolean;
  wide?: boolean;
  children: any;
}) {
  return (
    <label className={wide ? 'wide' : ''}>
      <span>
        {label}
        {required && <b> *</b>}
      </span>
      {children}
    </label>
  );
}
function ReviewGrid({ rows }: { rows: any[] }) {
  return (
    <dl className="review-grid">
      {rows.map(([a, b]) => (
        <div key={a}>
          <dt>{a}</dt>
          <dd>{b || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
function calculateAge(date: string) {
  if (!date) return 0;
  const born = new Date(`${date}T00:00:00`);
  const now = new Date();
  let result = now.getFullYear() - born.getFullYear();
  if (
    now.getMonth() < born.getMonth() ||
    (now.getMonth() === born.getMonth() && now.getDate() < born.getDate())
  )
    result--;
  return Math.max(0, result);
}
function capital(value: string) {
  return value[0].toUpperCase() + value.slice(1);
}
function messageOf(e: unknown) {
  return e instanceof Error
    ? e.message
    : 'The admission operation could not be completed.';
}
function readFile(file: File) {
  return new Promise<Attachment>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(new Error('The selected file could not be read.'));
    reader.onload = () =>
      resolve({
        name: file.name,
        type: file.type,
        size: file.size,
        dataUrl: String(reader.result),
      });
    reader.readAsDataURL(file);
  });
}
