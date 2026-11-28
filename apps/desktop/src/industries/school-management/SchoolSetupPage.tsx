import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, GraduationCap, ImagePlus, Info, Pencil, Plus, Save, Settings, X } from 'lucide-react';
import type { AcademicYear, AuthSession, SchoolProfile, SchoolSetupProgressItem } from '@yenkasa/contracts';
import { academicYearsApi, schoolSetupApi, type AcademicYearDraft } from '../../renderer/api';
import { schoolCountries, schoolLevels, schoolLocations, schoolSetupSteps, schoolTypes } from './schoolLocations';

type SchoolSetupPageProps = { session?: AuthSession | null; onCancel?: () => void };
type ProfileDraft = Omit<SchoolProfile, 'id' | 'companyId' | 'setupStatus' | 'createdAt' | 'updatedAt'>;
type Errors = Partial<Record<keyof ProfileDraft | 'schoolLevels', string>>;
type PeriodDraft = AcademicYearDraft['periods'][number];

const emptyDraft: ProfileDraft = {
  schoolName: '', schoolType: '', schoolLevels: [], registrationNumber: '', motto: '', country: 'Ghana',
  region: '', district: '', address: '', telephone: '', email: '', logoRef: '',
};
const emptyYear: AcademicYearDraft = { name: '', startDate: '', endDate: '', periodType: 'TERMS', isActive: false, periods: [] };

export function SchoolSetupPage({ session, onCancel }: SchoolSetupPageProps) {
  const [draft, setDraft] = useState<ProfileDraft>(emptyDraft);
  const [savedDraft, setSavedDraft] = useState<ProfileDraft>(emptyDraft);
  const [progress, setProgress] = useState<SchoolSetupProgressItem[]>([]);
  const [activeStep, setActiveStep] = useState(1);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [yearDraft, setYearDraft] = useState<AcademicYearDraft>(emptyYear);
  const [editingYearId, setEditingYearId] = useState('');
  const [canCompleteYears, setCanCompleteYears] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingYears, setLoadingYears] = useState(false);
  const [saving, setSaving] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const regions = useMemo(() => Object.keys(schoolLocations[draft.country] ?? {}), [draft.country]);
  const districts = useMemo(() => schoolLocations[draft.country]?.[draft.region] ?? [], [draft.country, draft.region]);

  useEffect(() => {
    schoolSetupApi.get(session ?? undefined)
      .then((state) => {
        setProgress(state.progress);
        if (state.profile) {
          const next = profileToDraft(state.profile);
          setDraft(next);
          setSavedDraft(next);
        }
        const firstIncomplete = state.progress.findIndex((item) => item.status !== 'COMPLETED');
        setActiveStep(firstIncomplete < 0 ? 6 : firstIncomplete + 1);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load school setup.'))
      .finally(() => setLoading(false));
  }, [session]);

  useEffect(() => {
    if (activeStep !== 2) return;
    setLoadingYears(true);
    academicYearsApi.list(session ?? undefined)
      .then((state) => {
        setYears(state.academicYears);
        setCanCompleteYears(state.canComplete);
        if (state.progress) setProgress(state.progress);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load academic years.'))
      .finally(() => setLoadingYears(false));
  }, [activeStep, session]);

  const update = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setMessage(''); setError('');
  };
  const chooseCountry = (country: string) => {
    setDraft((current) => ({ ...current, country, region: '', district: '' }));
    setErrors((current) => ({ ...current, country: undefined, region: undefined, district: undefined }));
  };
  const chooseRegion = (region: string) => {
    setDraft((current) => ({ ...current, region, district: '' }));
    setErrors((current) => ({ ...current, region: undefined, district: undefined }));
  };
  const toggleLevel = (level: string) => update('schoolLevels', draft.schoolLevels.includes(level) ? draft.schoolLevels.filter((item) => item !== level) : [...draft.schoolLevels, level]);

  const validateProfile = (): Errors => {
    const next: Errors = {};
    if (!draft.schoolName.trim()) next.schoolName = 'Enter the school name.';
    if (!draft.schoolType) next.schoolType = 'Choose the school type.';
    if (!draft.schoolLevels.length) next.schoolLevels = 'Select at least one educational level.';
    if (!draft.country) next.country = 'Choose the country.';
    if (!draft.region) next.region = 'Choose the region.';
    if (!draft.address.trim()) next.address = 'Enter the school address.';
    if (draft.email.trim() && !/^\S+@\S+\.\S+$/.test(draft.email.trim())) next.email = 'Enter a valid email address.';
    if (draft.telephone.trim() && !/^[+0-9][0-9 ()-]{7,}$/.test(draft.telephone.trim())) next.telephone = 'Enter a valid telephone number.';
    return next;
  };

  const saveProfile = async () => {
    const nextErrors = validateProfile(); setErrors(nextErrors); setMessage(''); setError('');
    if (Object.keys(nextErrors).length) { setError('Review the highlighted school profile fields before saving.'); return false; }
    setSaving(true);
    try {
      const state = await schoolSetupApi.saveProfile(draft, session ?? undefined);
      setProgress(state.progress);
      if (state.profile) { const next = profileToDraft(state.profile); setDraft(next); setSavedDraft(next); }
      window.dispatchEvent(new Event('yenkasa-branding-changed'));
      setMessage('School profile saved locally to SQLite.');
      return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save the school profile.'); return false; }
    finally { setSaving(false); }
  };

  const saveAcademicYear = async () => {
    setMessage(''); setError('');
    if (!yearDraft.name.trim() || !yearDraft.startDate || !yearDraft.endDate) { setError('Enter the academic year name, start date and end date.'); return; }
    if (!yearDraft.periods.length) { setError('Add at least one academic period.'); return; }
    if (yearDraft.periods.some((period) => !period.name.trim() || !period.startDate || !period.endDate)) { setError('Complete the name and dates for every academic period.'); return; }
    setSaving(true);
    try {
      const state = editingYearId
        ? await academicYearsApi.update(editingYearId, yearDraft, session ?? undefined)
        : await academicYearsApi.create(yearDraft, session ?? undefined);
      setYears(state.academicYears); setCanCompleteYears(state.canComplete);
      if (state.progress) setProgress(state.progress);
      setYearDraft(yearToDraft(state.academicYear)); setEditingYearId(state.academicYear.id);
      setMessage(state.canComplete ? 'Academic year and periods saved to SQLite. Active year and period are set.' : 'Academic year and periods saved to SQLite. Set one active year and current period to complete this step.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to save this academic year.'); }
    finally { setSaving(false); }
  };

  const editYear = (year: AcademicYear, deactivate = false) => {
    setEditingYearId(year.id);
    setYearDraft({ name: year.name, startDate: year.startDate, endDate: year.endDate, periodType: year.periodType, isActive: deactivate ? false : year.isActive, periods: year.periods.map((period) => ({ id: period.id, name: period.name, startDate: period.startDate, endDate: period.endDate, isCurrent: !deactivate && period.isCurrent })) });
    setMessage(deactivate ? 'Review the saved dates, then save to deactivate this academic year.' : 'Editing saved academic year. Save to apply changes.'); setError('');
  };

  const updatePeriod = (index: number, key: keyof PeriodDraft, value: string | boolean) => {
    setYearDraft((current) => ({ ...current, periods: current.periods.map((period, periodIndex) => periodIndex === index ? { ...period, [key]: value } : period) }));
    setError(''); setMessage('');
  };
  const addPeriod = () => {
    const nextNumber = yearDraft.periods.length + 1;
    const prefix = yearDraft.periodType === 'SEMESTERS' ? 'Semester' : 'Term';
    setYearDraft((current) => ({ ...current, periods: [...current.periods, { id: '', name: `${prefix} ${nextNumber}`, startDate: '', endDate: '', isCurrent: false }] }));
  };
  const removePeriod = (index: number) => setYearDraft((current) => ({ ...current, periods: current.periods.filter((_, periodIndex) => periodIndex !== index) }));

  const nextStep = async () => {
    if (activeStep === 1) { if (await saveProfile()) setActiveStep(2); return; }
    if (activeStep === 2) {
      if (!canCompleteYears) { setError('Save an active academic year with exactly one current period before continuing.'); return; }
      setActiveStep(3);
    }
  };
  const pickLogo = async () => {
    if (!window.desktopBridge?.school) { setError('The native school logo picker is unavailable in this environment.'); return; }
    setLogoBusy(true); setError('');
    try { const selected = await window.desktopBridge.school.pickLogo(); if (selected) update('logoRef', selected.dataUrl); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to choose the school logo.'); }
    finally { setLogoBusy(false); }
  };
  const reset = () => { setDraft(savedDraft); setYearDraft(emptyYear); setEditingYearId(''); setErrors({}); setError(''); setMessage('Unsaved changes were cancelled.'); };

  const completedCount = progress.filter((item) => item.status === 'COMPLETED').length;
  return (
    <div className="school-setup-page">
      <div className="school-setup-breadcrumb">⌂ &nbsp;›&nbsp; School Management &nbsp;›&nbsp; <strong>School Setup</strong></div>
      <section className="school-setup-heading"><div className="school-setup-heading-icon"><Settings size={31} /></div><div><h1>School Setup</h1><p>Configure your school, academic periods, classes, subjects and essential settings.</p></div></section>
      <div className="school-step-tabs" role="tablist" aria-label="School setup steps">
        {schoolSetupSteps.map(([key, label], index) => {
          const completed = progress[index]?.status === 'COMPLETED';
          const enabled = index === 0 || progress.slice(0, index).every((item) => item.status === 'COMPLETED');
          return <button key={key} type="button" role="tab" aria-selected={activeStep === index + 1} className={activeStep === index + 1 ? 'active' : completed ? 'completed' : ''} disabled={!enabled} onClick={() => { setActiveStep(index + 1); setError(''); setMessage(''); }}><span>{completed ? <Check size={15} /> : index + 1}</span>{label}</button>;
        })}
      </div>
      {loading ? <div className="school-setup-loading">Loading saved school setup…</div> : <>
        {activeStep === 2 ? <>
          {loadingYears ? <div className="school-setup-loading">Loading saved academic years…</div> : <div className="school-academic-grid">
            <section className="school-setup-card school-academic-card">
              <div className="school-card-heading"><div className="school-card-icon"><GraduationCap size={24} /></div><div><h2>Academic Year</h2><p>Create and manage academic years for your school.</p></div></div>
              <div className="school-academic-form">
                <SchoolField label="Academic Year Name" required value={yearDraft.name} onChange={(value) => setYearDraft((current) => ({ ...current, name: value }))} />
                <SchoolField label="Start Date" required type="date" value={yearDraft.startDate} onChange={(value) => setYearDraft((current) => ({ ...current, startDate: value }))} />
                <SchoolField label="End Date" required type="date" value={yearDraft.endDate} onChange={(value) => setYearDraft((current) => ({ ...current, endDate: value }))} />
                <label className="school-active-toggle"><input type="checkbox" checked={yearDraft.isActive} onChange={(event) => setYearDraft((current) => ({ ...current, isActive: event.target.checked, periods: current.periods.map((period, index) => ({ ...period, isCurrent: event.target.checked ? (period.isCurrent || index === 0) : false })) }))} /><span>Set as Active Academic Year</span></label>
                <div className="school-academic-form-actions"><button className="school-outline-button" type="button" onClick={addPeriod}><Plus size={15} /> Add Period</button><button className="school-primary-button" type="button" disabled={saving} onClick={() => void saveAcademicYear()}><Save size={15} /> {saving ? 'Saving…' : editingYearId ? 'Save Changes' : 'Add Academic Year'}</button></div>
              </div>
              <div className="school-year-list-heading"><h3>Academic Years</h3><span>{years.length} saved</span><button className="school-outline-button" type="button" onClick={() => { setYearDraft(emptyYear); setEditingYearId(''); setMessage(''); setError(''); }}><Plus size={14} /> New Academic Year</button></div>
              <div className="school-year-table-wrap"><table className="school-year-table"><thead><tr><th>Academic Year</th><th>Periods</th><th>Start Date</th><th>End Date</th><th>Status</th><th>Actions</th></tr></thead><tbody>
                {years.map((year) => <tr key={year.id}><td>{year.name}</td><td>{year.periods.filter((period) => period.active !== false).length} {year.periodType === 'SEMESTERS' ? 'Semesters' : 'Terms'}</td><td>{formatDate(year.startDate)}</td><td>{formatDate(year.endDate)}</td><td><span className={year.isActive ? 'school-year-status active' : 'school-year-status'}>{year.isActive ? 'Active' : 'Saved'}</span></td><td><button className="school-icon-button" aria-label={`Edit ${year.name}`} title="Edit" onClick={() => editYear(year)}><Pencil size={15} /></button>{year.isActive && <button className="school-icon-button" aria-label={`Deactivate ${year.name}`} title="Deactivate" onClick={() => editYear(year, true)}><X size={16} /></button>}</td></tr>)}
                {!years.length && <tr><td colSpan={6} className="school-empty-row">No academic years saved yet. Enter a year above to begin.</td></tr>}
              </tbody></table></div>
            </section>
            <section className="school-setup-card school-academic-card">
              <div className="school-card-heading"><div className="school-card-icon"><CalendarDays size={23} /></div><div><h2>Academic Terms</h2><p>Define configurable academic periods for this academic year.</p></div></div>
              <div className="school-period-controls"><fieldset><legend>Period Structure</legend><label><input type="radio" name="periodType" checked={yearDraft.periodType === 'TERMS'} onChange={() => setYearDraft((current) => ({ ...current, periodType: 'TERMS' }))} /> Terms</label><label><input type="radio" name="periodType" checked={yearDraft.periodType === 'SEMESTERS'} onChange={() => setYearDraft((current) => ({ ...current, periodType: 'SEMESTERS' }))} /> Semesters</label></fieldset><span>{yearDraft.periods.length} period{yearDraft.periods.length === 1 ? '' : 's'}</span></div>
              <div className="school-period-list">{yearDraft.periods.map((period, index) => <div className="school-period-row" key={`${period.id || 'new'}-${index}`}>
                <div className="school-period-name"><strong>{period.name || `Period ${index + 1}`}</strong><small>{period.isCurrent ? 'Current period' : `${yearDraft.periodType === 'SEMESTERS' ? 'Semester' : 'Term'} ${index + 1}`}</small></div>
                <SchoolField label="Period Name" required value={period.name} onChange={(value) => updatePeriod(index, 'name', value)} />
                <SchoolField label="Start Date" required type="date" value={period.startDate} onChange={(value) => updatePeriod(index, 'startDate', value)} />
                <SchoolField label="End Date" required type="date" value={period.endDate} onChange={(value) => updatePeriod(index, 'endDate', value)} />
                <label className="school-current-period"><input type="radio" name="currentAcademicPeriod" checked={period.isCurrent} disabled={!yearDraft.isActive} onChange={() => setYearDraft((current) => ({ ...current, periods: current.periods.map((item, periodIndex) => ({ ...item, isCurrent: periodIndex === index })) }))} /> Current</label>
                <button className="school-icon-button" type="button" aria-label={`Remove ${period.name || 'period'}`} onClick={() => removePeriod(index)}><X size={16} /></button>
              </div>)}
                {!yearDraft.periods.length && <div className="school-period-empty"><CalendarDays size={24} /><span>Add the periods your school uses. Term or semester count is configurable.</span></div>}
              </div>
              <button className="school-outline-button school-add-period" type="button" onClick={addPeriod}><Plus size={15} /> Add Period</button>
              <div className="school-period-hint"><Info size={17} /><span>Periods must fit inside the academic year and cannot overlap. Activate the year and mark one current period before continuing.</span></div>
            </section>
          </div>}
        </> : <div className="school-setup-grid">
          <section className="school-setup-card school-profile-card">
            {activeStep === 1 ? <>
              <div className="school-card-heading"><div className="school-card-icon"><Settings size={23} /></div><div><h2>School Profile</h2><p>Enter the basic information about your school.</p></div></div>
              <div className="school-profile-form"><div className="school-profile-fields">
                <SchoolField label="School Name" required value={draft.schoolName} error={errors.schoolName} onChange={(value) => update('schoolName', value)} />
                <SchoolSelect label="School Type" required value={draft.schoolType} error={errors.schoolType} options={schoolTypes.map(([value, label]) => [value, label])} onChange={(value) => update('schoolType', value)} />
                <fieldset className={errors.schoolLevels ? 'school-levels invalid' : 'school-levels'}><legend>School Level(s) <em>*</em></legend><div className="school-level-options">{schoolLevels.map(([value, label]) => <label key={value}><input type="checkbox" checked={draft.schoolLevels.includes(value)} onChange={() => toggleLevel(value)} /> <span>{label}</span></label>)}</div>{errors.schoolLevels && <small className="school-field-error">{errors.schoolLevels}</small>}</fieldset>
                <SchoolField label="Registration Number" value={draft.registrationNumber} onChange={(value) => update('registrationNumber', value)} />
                <SchoolField label="Motto" value={draft.motto} onChange={(value) => update('motto', value)} />
              </div><div className="school-logo-field"><label>School Logo</label><div className="school-logo-preview">{draft.logoRef ? <img src={draft.logoRef} alt="Selected school logo" /> : <ImagePlus size={48} />}</div><div className="school-logo-actions"><button className="school-outline-button" type="button" onClick={() => void pickLogo()} disabled={logoBusy}>{logoBusy ? 'Selecting…' : 'Change Logo'}</button>{draft.logoRef && <button className="school-danger-button" type="button" onClick={() => update('logoRef', '')}><X size={14} /> Remove</button>}</div><small>PNG, JPEG or WebP (max 2 MB)</small></div>
                <div className="school-location-fields"><SchoolSelect label="Country" required value={draft.country} error={errors.country} options={schoolCountries.map((country) => [country, country])} onChange={chooseCountry} /><SchoolSelect label="Region" required value={draft.region} error={errors.region} options={regions.map((region) => [region, region])} onChange={chooseRegion} disabled={!regions.length} /><SchoolSelect label="District" value={draft.district} error={errors.district} options={districts.map((district) => [district, district])} onChange={(value) => update('district', value)} disabled={!districts.length} /><SchoolField label="School Address" required value={draft.address} error={errors.address} onChange={(value) => update('address', value)} textarea /><SchoolField label="Telephone" value={draft.telephone} error={errors.telephone} onChange={(value) => update('telephone', value)} /><SchoolField label="Email" value={draft.email} error={errors.email} onChange={(value) => update('email', value)} type="email" /></div>
              </div>
            </> : <ComingSoonStep step={activeStep} />}
          </section>
          <aside className="school-setup-card school-progress-card"><div className="school-card-heading"><div className="school-card-icon"><Settings size={21} /></div><div><h2>Setup Progress</h2><p>{completedCount} of 6 completed</p></div></div><div className="school-progress-bar"><span style={{ width: `${Math.round((completedCount / 6) * 100)}%` }} /></div><div className="school-progress-list">{schoolSetupSteps.map(([key, label, description], index) => { const item = progress.find((entry) => entry.key === key); const completed = item?.status === 'COMPLETED'; const enabled = index === 0 || progress.slice(0, index).every((entry) => entry.status === 'COMPLETED'); return <button key={key} type="button" className={completed ? 'completed' : activeStep === index + 1 ? 'current' : ''} onClick={() => enabled && setActiveStep(index + 1)} disabled={!enabled}><span className="school-progress-dot">{completed ? <Check size={13} /> : ''}</span><span><strong>{label}</strong><small>{description}</small></span></button>; })}</div><div className="school-info-note"><Info size={19} /><span>You can update these settings later from School Settings.</span></div></aside>
        </div>}
        <footer className="school-setup-actions"><button className="school-outline-button" type="button" onClick={onCancel ?? reset}><X size={16} /> Cancel</button><div>{activeStep > 1 && <button className="school-outline-button" type="button" onClick={() => setActiveStep(activeStep - 1)}>← Previous</button>}<button className="school-primary-button" type="button" disabled={saving || (activeStep === 2 && !canCompleteYears)} onClick={() => void nextStep()}>{saving ? 'Saving…' : activeStep === 1 ? <>Save & Continue <Save size={16} /></> : activeStep === 2 ? <>Next: Classes & Streams <span>→</span></> : <>Next <span>→</span></>}</button></div>{message && <small className="school-save-status" role="status">{message}</small>}{error && <small className="school-save-error" role="alert">{error}</small>}</footer>
      </>}
    </div>
  );
}

function formatDate(value: string) { if (!value) return '—'; return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`)); }
function yearToDraft(year: AcademicYear): AcademicYearDraft { return { name: year.name, startDate: year.startDate, endDate: year.endDate, periodType: year.periodType, isActive: year.isActive, periods: year.periods.filter((period) => period.active !== false).map((period) => ({ id: period.id, name: period.name, startDate: period.startDate, endDate: period.endDate, isCurrent: period.isCurrent })) }; }
function profileToDraft(profile: SchoolProfile): ProfileDraft { return { schoolName: profile.schoolName, schoolType: profile.schoolType, schoolLevels: profile.schoolLevels, registrationNumber: profile.registrationNumber, motto: profile.motto, country: profile.country, region: profile.region, district: profile.district, address: profile.address, telephone: profile.telephone, email: profile.email, logoRef: profile.logoRef }; }
function SchoolField({ label, value, onChange, required, error, textarea = false, type = 'text' }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; error?: string; textarea?: boolean; type?: string }) {
  return <label className={error ? 'school-field invalid' : 'school-field'}>{label}{required && <em> *</em>}{textarea ? <textarea value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={Boolean(error)} /> : <input type={type} value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={Boolean(error)} />}{error && <small className="school-field-error">{error}</small>}</label>;
}
function SchoolSelect({ label, value, options, onChange, required, error, disabled = false }: { label: string; value: string; options: Array<[string, string]>; onChange: (value: string) => void; required?: boolean; error?: string; disabled?: boolean }) {
  return <label className={error ? 'school-field invalid' : 'school-field'}>{label}{required && <em> *</em>}<select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} aria-invalid={Boolean(error)}><option value="">Select {label.toLowerCase()}</option>{options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}</select>{error && <small className="school-field-error">{error}</small>}</label>;
}
function ComingSoonStep({ step }: { step: number }) { const [, label, description] = schoolSetupSteps[step - 1]; return <div className="school-coming-soon"><Settings size={48} /><h2>{label}</h2><p>{description}</p><strong>Coming Soon</strong><small>This step will be enabled after its preceding setup page is implemented and validated.</small></div>; }
