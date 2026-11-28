import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ImagePlus, Info, Save, Settings, X } from 'lucide-react';
import type { AuthSession, SchoolProfile, SchoolSetupProgressItem } from '@yenkasa/contracts';
import { schoolSetupApi } from './api';
import { schoolCountries, schoolLevels, schoolLocations, schoolSetupSteps, schoolTypes } from './schoolLocations';

type SchoolSetupPageProps = { session?: AuthSession | null; onCancel?: () => void };
type ProfileDraft = Omit<SchoolProfile, 'id' | 'companyId' | 'setupStatus' | 'createdAt' | 'updatedAt'>;
type Errors = Partial<Record<keyof ProfileDraft | 'schoolLevels', string>>;

const emptyDraft: ProfileDraft = {
  schoolName: '', schoolType: '', schoolLevels: [], registrationNumber: '', motto: '', country: 'Ghana',
  region: '', district: '', address: '', telephone: '', email: '', logoRef: '',
};

export function SchoolSetupPage({ session, onCancel }: SchoolSetupPageProps) {
  const [draft, setDraft] = useState<ProfileDraft>(emptyDraft);
  const [savedDraft, setSavedDraft] = useState<ProfileDraft>(emptyDraft);
  const [progress, setProgress] = useState<SchoolSetupProgressItem[]>([]);
  const [activeStep, setActiveStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const regions = useMemo(() => Object.keys(schoolLocations[draft.country] ?? {}), [draft.country]);
  const districts = useMemo(() => schoolLocations[draft.country]?.[draft.region] ?? [], [draft.country, draft.region]);
  const firstIncomplete = progress.findIndex((item) => item.status !== 'COMPLETED');

  useEffect(() => {
    schoolSetupApi.get(session ?? undefined)
      .then((state) => {
        setProgress(state.progress);
        if (state.profile) {
          const next = profileToDraft(state.profile);
          setDraft(next);
          setSavedDraft(next);
        }
        const first = state.progress.findIndex((item) => item.status !== 'COMPLETED');
        setActiveStep(first < 0 ? 1 : first + 1);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load school setup.'))
      .finally(() => setLoading(false));
  }, [session]);

  const update = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setMessage('');
    setError('');
  };

  const chooseCountry = (country: string) => {
    setDraft((current) => ({ ...current, country, region: '', district: '' }));
    setErrors((current) => ({ ...current, country: undefined, region: undefined, district: undefined }));
  };

  const chooseRegion = (region: string) => {
    setDraft((current) => ({ ...current, region, district: '' }));
    setErrors((current) => ({ ...current, region: undefined, district: undefined }));
  };

  const toggleLevel = (level: string) => {
    const next = draft.schoolLevels.includes(level)
      ? draft.schoolLevels.filter((item) => item !== level)
      : [...draft.schoolLevels, level];
    update('schoolLevels', next);
  };

  const validate = (): Errors => {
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
    const nextErrors = validate();
    setErrors(nextErrors);
    setMessage('');
    setError('');
    if (Object.keys(nextErrors).length) {
      setError('Review the highlighted school profile fields before saving.');
      return false;
    }
    setSaving(true);
    try {
      const state = await schoolSetupApi.saveProfile(draft, session ?? undefined);
      setProgress(state.progress);
      if (state.profile) {
        const next = profileToDraft(state.profile);
        setDraft(next);
        setSavedDraft(next);
      }
      window.dispatchEvent(new Event('yenkasa-branding-changed'));
      setMessage('School profile saved locally to SQLite.');
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save the school profile.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const nextStep = async () => {
    if (activeStep === 1) {
      if (await saveProfile()) setActiveStep(2);
      return;
    }
    setMessage('This setup step is queued for the next School Management implementation pass.');
  };

  const pickLogo = async () => {
    if (!window.desktopBridge?.school) {
      setError('The native school logo picker is unavailable in this environment.');
      return;
    }
    setLogoBusy(true);
    setError('');
    try {
      const selected = await window.desktopBridge.school.pickLogo();
      if (selected) update('logoRef', selected.dataUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to choose the school logo.');
    } finally {
      setLogoBusy(false);
    }
  };

  const reset = () => {
    setDraft(savedDraft);
    setErrors({});
    setError('');
    setMessage('Unsaved changes were cancelled.');
  };

  return (
    <div className="school-setup-page">
      <div className="school-setup-breadcrumb">⌂ &nbsp;›&nbsp; School Management &nbsp;›&nbsp; <strong>School Setup</strong></div>
      <section className="school-setup-heading">
        <div className="school-setup-heading-icon"><Settings size={31} /></div>
        <div><h1>School Setup</h1><p>Configure your school, academic periods, classes, subjects and essential settings.</p></div>
      </section>
      <div className="school-step-tabs" role="tablist" aria-label="School setup steps">
        {schoolSetupSteps.map(([key, label], index) => {
          const completed = progress[index]?.status === 'COMPLETED';
          const enabled = index === 0 || completed;
          return <button key={key} type="button" role="tab" aria-selected={activeStep === index + 1} className={activeStep === index + 1 ? 'active' : completed ? 'completed' : ''} disabled={!enabled} onClick={() => setActiveStep(index + 1)}><span>{completed ? <Check size={15} /> : index + 1}</span>{label}</button>;
        })}
      </div>
      {loading ? <div className="school-setup-loading">Loading saved school setup…</div> : <>
        <div className="school-setup-grid">
          <section className="school-setup-card school-profile-card">
            {activeStep === 1 ? <>
              <div className="school-card-heading"><div className="school-card-icon"><Settings size={23} /></div><div><h2>School Profile</h2><p>Enter the basic information about your school.</p></div></div>
              <div className="school-profile-form">
                <div className="school-profile-fields">
                  <SchoolField label="School Name" required value={draft.schoolName} error={errors.schoolName} onChange={(value) => update('schoolName', value)} />
                  <SchoolSelect label="School Type" required value={draft.schoolType} error={errors.schoolType} options={schoolTypes.map(([value, label]) => [value, label])} onChange={(value) => update('schoolType', value)} />
                  <fieldset className={errors.schoolLevels ? 'school-levels invalid' : 'school-levels'}><legend>School Level(s) <em>*</em></legend><div className="school-level-options">{schoolLevels.map(([value, label]) => <label key={value}><input type="checkbox" checked={draft.schoolLevels.includes(value)} onChange={() => toggleLevel(value)} /> <span>{label}</span></label>)}</div>{errors.schoolLevels && <small className="school-field-error">{errors.schoolLevels}</small>}</fieldset>
                  <SchoolField label="Registration Number" value={draft.registrationNumber} onChange={(value) => update('registrationNumber', value)} />
                  <SchoolField label="Motto" value={draft.motto} onChange={(value) => update('motto', value)} />
                </div>
                <div className="school-logo-field"><label>School Logo</label><div className="school-logo-preview">{draft.logoRef ? <img src={draft.logoRef} alt="Selected school logo" /> : <ImagePlus size={48} />}</div><div className="school-logo-actions"><button className="school-outline-button" type="button" onClick={() => void pickLogo()} disabled={logoBusy}>{logoBusy ? 'Selecting…' : 'Change Logo'}</button>{draft.logoRef && <button className="school-danger-button" type="button" onClick={() => update('logoRef', '')}><X size={14} /> Remove</button>}</div><small>PNG, JPEG or WebP (max 2 MB)</small></div>
                <div className="school-location-fields">
                  <SchoolSelect label="Country" required value={draft.country} error={errors.country} options={schoolCountries.map((country) => [country, country])} onChange={chooseCountry} />
                  <SchoolSelect label="Region" required value={draft.region} error={errors.region} options={regions.map((region) => [region, region])} onChange={chooseRegion} disabled={!regions.length} />
                  <SchoolSelect label="District" value={draft.district} error={errors.district} options={districts.map((district) => [district, district])} onChange={(value) => update('district', value)} disabled={!districts.length} />
                  <SchoolField label="School Address" required value={draft.address} error={errors.address} onChange={(value) => update('address', value)} textarea />
                  <SchoolField label="Telephone" value={draft.telephone} error={errors.telephone} onChange={(value) => update('telephone', value)} />
                  <SchoolField label="Email" value={draft.email} error={errors.email} onChange={(value) => update('email', value)} type="email" />
                </div>
              </div>
            </> : <ComingSoonStep step={activeStep} />}
          </section>
          <aside className="school-setup-card school-progress-card"><div className="school-card-heading"><div className="school-card-icon"><Settings size={21} /></div><div><h2>Setup Progress</h2><p>{progress.filter((item) => item.status === 'COMPLETED').length} of 6 completed</p></div></div><div className="school-progress-bar"><span style={{ width: `${Math.round((progress.filter((item) => item.status === 'COMPLETED').length / 6) * 100)}%` }} /></div><div className="school-progress-list">{schoolSetupSteps.map(([key, label, description], index) => { const item = progress.find((entry) => entry.key === key); const completed = item?.status === 'COMPLETED'; return <button key={key} type="button" className={completed ? 'completed' : activeStep === index + 1 ? 'current' : ''} onClick={() => (index === 0 || completed) && setActiveStep(index + 1)} disabled={index !== 0 && !completed}><span className="school-progress-dot">{completed ? <Check size={13} /> : ''}</span><span><strong>{label}</strong><small>{description}</small></span></button>; })}</div><div className="school-info-note"><Info size={19} /><span>You can update these settings later from School Settings.</span></div></aside>
        </div>
        <footer className="school-setup-actions"><button className="school-outline-button" type="button" onClick={onCancel ?? reset}><X size={16} /> Cancel</button><div><button className="school-outline-button" type="button" disabled={activeStep === 1} onClick={() => setActiveStep((current) => Math.max(1, current - 1))}><ArrowLeft size={16} /> Previous</button><button className="school-primary-button" type="button" disabled={saving} onClick={() => void nextStep()}>{activeStep === 1 ? <><Save size={16} /> Save &amp; Next: Academic Year &amp; Terms</> : <>Next <ArrowRight size={16} /></>}</button></div>{message && <small className="school-save-status" role="status">{message}</small>}{error && <small className="school-save-error" role="alert">{error}</small>}{firstIncomplete < 0 && <small className="school-save-status">Setup profile is ready for review.</small>}</footer>
      </>}
    </div>
  );
}

function profileToDraft(profile: SchoolProfile): ProfileDraft {
  return { schoolName: profile.schoolName, schoolType: profile.schoolType, schoolLevels: profile.schoolLevels, registrationNumber: profile.registrationNumber, motto: profile.motto, country: profile.country, region: profile.region, district: profile.district, address: profile.address, telephone: profile.telephone, email: profile.email, logoRef: profile.logoRef };
}

function SchoolField({ label, value, onChange, required, error, textarea = false, type = 'text' }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; error?: string; textarea?: boolean; type?: string }) {
  return <label className={error ? 'school-field invalid' : 'school-field'}>{label}{required && <em> *</em>}{textarea ? <textarea value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={Boolean(error)} /> : <input type={type} value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={Boolean(error)} />}{error && <small className="school-field-error">{error}</small>}</label>;
}

function SchoolSelect({ label, value, options, onChange, required, error, disabled = false }: { label: string; value: string; options: Array<[string, string]>; onChange: (value: string) => void; required?: boolean; error?: string; disabled?: boolean }) {
  return <label className={error ? 'school-field invalid' : 'school-field'}>{label}{required && <em> *</em>}<select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} aria-invalid={Boolean(error)}><option value="">Select {label.toLowerCase()}</option>{options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}</select>{error && <small className="school-field-error">{error}</small>}</label>;
}

function ComingSoonStep({ step }: { step: number }) {
  const [, label, description] = schoolSetupSteps[step - 1];
  return <div className="school-coming-soon"><Settings size={48} /><h2>{label}</h2><p>{description}</p><strong>Coming Soon</strong><small>This step will be enabled after the School Profile implementation is validated.</small></div>;
}
