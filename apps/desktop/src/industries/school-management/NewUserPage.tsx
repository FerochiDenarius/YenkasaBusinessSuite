import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  User,
  ShieldCheck,
  GraduationCap,
  Lock,
  Eye,
  EyeOff,
  UserPlus,
  Settings,
  X,
} from 'lucide-react';

import './user-management.css';
import { schoolRecordsApi, type SchoolRecord } from '../../renderer/api';

export type NewUserData = {
  fullName: string;
  username: string;
  email: string;
  phone: string;
  role: string;
  staffId: string;
  position: string;
  department: string;
  staffRecordId?: string;
  password: string;
  active: boolean;
};

type Props = {
  onCancel: () => void;
  onCreate?: (data: NewUserData) => Promise<void>;
};

export const NEW_USER_ROLES = [
  { label: 'Headmaster', value: 'HEADMASTER' },
  { label: 'Administrator', value: 'SCHOOL_ADMINISTRATOR' },
  { label: 'Teacher', value: 'TEACHER' },
  { label: 'Cashier', value: 'CASHIER' },
  { label: 'Accountant', value: 'ACCOUNTANT' },
  { label: 'Admissions Officer', value: 'ADMISSIONS_OFFICER' },
];

export function validateNewUserData(
  data: NewUserData,
  confirmPassword: string,
): string {
  if (!data.fullName.trim()) return 'Full name is required.';
  if (!/^[a-zA-Z0-9._-]{3,50}$/.test(data.username.trim())) {
    return 'Username must contain 3–50 letters, numbers, dots, underscores or hyphens.';
  }
  if (
    data.email.trim() &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())
  ) {
    return 'Enter a valid email address.';
  }
  if (!NEW_USER_ROLES.some((role) => role.value === data.role)) {
    return 'Please select a supported user role.';
  }
  if (data.password.length < 8) {
    return 'Password must contain at least 8 characters.';
  }
  if (data.password !== confirmPassword) {
    return 'Passwords do not match.';
  }
  return '';
}

const positions = [
  'Headmaster',
  'Assistant Headmaster',
  'Administrator',
  'Class Teacher',
  'Subject Teacher',
  'Cashier',
  'Accountant',
  'Admissions Officer',
  'Other',
];

const departments = [
  'Administration',
  'Teaching',
  'Finance',
  'Admissions',
  'Other',
];

export function NewUserPage({ onCancel, onCreate }: Props) {
  const [data, setData] = useState<NewUserData>({
    fullName: '',
    username: '',
    email: '',
    phone: '',
    role: '',
    staffId: '',
    position: '',
    department: '',
    password: '',
    active: true,
  });

  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);

  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [staffRecords, setStaffRecords] = useState<SchoolRecord[]>([]);
  const [staffRecordsError, setStaffRecordsError] = useState('');
  const submitting = useRef(false);

  useEffect(() => {
    let active = true;
    schoolRecordsApi
      .list('teachers')
      .then((records) => {
        if (active) setStaffRecords(records);
      })
      .catch(() => {
        if (active) {
          setStaffRecordsError(
            'Existing staff records could not be loaded. You can still enter a Staff ID manually.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  function set<K extends keyof NewUserData>(key: K, value: NewUserData[K]) {
    setData((previous) => ({
      ...previous,
      [key]: value,
    }));

    setError('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (submitting.current) return;
    const validationError = validateNewUserData(data, confirmPassword);
    if (validationError) {
      setError(validationError);
      return;
    }

    if (!onCreate) {
      setError(
        'School account creation is not connected: the backend has no school-specific user creation endpoint. No account was created.',
      );
      return;
    }

    submitting.current = true;
    setSaving(true);

    try {
      await onCreate({
        ...data,
        fullName: data.fullName.trim(),
        username: data.username.trim(),
        email: data.email.trim(),
        phone: data.phone.trim(),
        staffId: data.staffId.trim(),
      });

      set('password', '');
      setConfirmPassword('');
      onCancel();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to create user account.',
      );
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <form className="um-card nu-page" onSubmit={handleSubmit} noValidate>
      {/* Page heading */}

      <div className="nu-heading">
        <button
          type="button"
          className="nu-back"
          onClick={onCancel}
          disabled={saving}
          aria-label="Back to users"
        >
          <ArrowLeft size={22} />
        </button>

        <h2>New User Account</h2>
      </div>

      <div className="nu-grid">
        {/* Left column */}

        <div className="nu-column">
          {/* Account Information */}

          <section className="nu-section">
            <h3>
              <User size={22} />
              Account Information
            </h3>

            <label>
              Full Name <span>*</span>
              <input
                required
                value={data.fullName}
                placeholder="e.g. Abena Mensah"
                onChange={(e) => set('fullName', e.target.value)}
              />
            </label>

            <label>
              Username <span>*</span>
              <input
                required
                autoComplete="off"
                value={data.username}
                placeholder="e.g. abena.mensah"
                onChange={(e) => set('username', e.target.value)}
              />
            </label>

            <label>
              Email (Optional)
              <input
                type="email"
                value={data.email}
                placeholder="e.g. abena@school.edu.gh"
                onChange={(e) => set('email', e.target.value)}
              />
            </label>

            <label>
              Phone (Optional)
              <input
                type="tel"
                value={data.phone}
                placeholder="e.g. 0244123456"
                onChange={(e) => set('phone', e.target.value)}
              />
            </label>
          </section>

          {/* Role and Access */}

          <section className="nu-section">
            <h3>
              <ShieldCheck size={22} />
              Role & Access
            </h3>

            <label>
              Role <span>*</span>
              <select
                required
                value={data.role}
                onChange={(e) => set('role', e.target.value)}
              >
                <option value="">Select role</option>

                {NEW_USER_ROLES.map((role) => (
                  <option key={role.value} value={role.value}>
                    {role.label}
                  </option>
                ))}
              </select>
            </label>

            <p className="nu-help">
              Determines the default permissions assigned to this account.
            </p>
          </section>
        </div>

        {/* Right column */}

        <div className="nu-column">
          {/* Professional Details */}

          <section className="nu-section">
            <h3>
              <GraduationCap size={22} />
              Professional Details
            </h3>

            <div className="nu-field-row">
              <label>
                Link Existing Staff Record (Optional)
                <select
                  value={data.staffRecordId ?? ''}
                  onChange={(event) => {
                    const record = staffRecords.find(
                      (item) => item.id === event.target.value,
                    );
                    if (!record) {
                      setData((previous) => ({
                        ...previous,
                        staffRecordId: '',
                      }));
                      return;
                    }
                    const recordText = (key: string) => {
                      const value = record.data[key];
                      return typeof value === 'string' ? value : '';
                    };
                    const roleValue = NEW_USER_ROLES.find(
                      (role) =>
                        role.label.toLowerCase() ===
                        recordText('role').toLowerCase(),
                    )?.value;
                    setData((previous) => ({
                      ...previous,
                      staffRecordId: record.id,
                      staffId: recordText('staffNumber') || record.recordKey,
                      fullName: recordText('fullName') || previous.fullName,
                      email: recordText('email') || previous.email,
                      phone: recordText('phone') || previous.phone,
                      position: recordText('role') || previous.position,
                      role: roleValue || previous.role,
                    }));
                    setError('');
                  }}
                >
                  <option value="">Enter details manually</option>
                  {staffRecords.map((record) => {
                    const name =
                      typeof record.data.fullName === 'string'
                        ? record.data.fullName
                        : record.recordKey;
                    return (
                      <option key={record.id} value={record.id}>
                        {name} · {record.recordKey}
                      </option>
                    );
                  })}
                </select>
              </label>

              <label>
                Staff ID (Optional)
                <input
                  value={data.staffId}
                  placeholder="e.g. ST-001"
                  onChange={(e) => {
                    set('staffId', e.target.value);
                    setData((previous) => ({
                      ...previous,
                      staffRecordId: '',
                    }));
                  }}
                />
              </label>

              <label>
                Position
                <select
                  value={data.position}
                  onChange={(e) => set('position', e.target.value)}
                >
                  <option value="">Select position</option>

                  {positions.map((position) => (
                    <option key={position} value={position}>
                      {position}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="nu-field-row">
              <label>
                Department
                <select
                  value={data.department}
                  onChange={(e) => set('department', e.target.value)}
                >
                  <option value="">Select department</option>

                  {departments.map((department) => (
                    <option key={department} value={department}>
                      {department}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          {/* Login and Security */}

          <section className="nu-section">
            <h3>
              <Lock size={22} />
              Login & Security
            </h3>

            <label>
              Password <span>*</span>
              <div className="nu-password">
                <input
                  required
                  minLength={8}
                  autoComplete="new-password"
                  type={showPassword ? 'text' : 'password'}
                  value={data.password}
                  placeholder="Enter password"
                  onChange={(e) => set('password', e.target.value)}
                />

                <button
                  type="button"
                  aria-label="Toggle password visibility"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>

            <label>
              Confirm Password <span>*</span>
              <div className="nu-password">
                <input
                  required
                  autoComplete="new-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  placeholder="Re-enter password"
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />

                <button
                  type="button"
                  aria-label="Toggle confirmation visibility"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                >
                  {showConfirmPassword ? (
                    <EyeOff size={18} />
                  ) : (
                    <Eye size={18} />
                  )}
                </button>
              </div>
            </label>

            <p className="nu-help">
              Password must contain at least 8 characters.
            </p>
          </section>

          {/* Account Status */}

          <section className="nu-section">
            <h3>
              <Settings size={22} />
              Account Status
            </h3>

            <div className="nu-status-row">
              <button
                type="button"
                role="switch"
                aria-label="Account active"
                aria-checked={data.active}
                className={`nu-switch ${data.active ? 'enabled' : ''}`}
                onClick={() => set('active', !data.active)}
              >
                <span />
              </button>

              <strong>{data.active ? 'Active' : 'Inactive'}</strong>
            </div>

            {staffRecordsError && (
              <p className="nu-staff-warning" role="status">
                {staffRecordsError}
              </p>
            )}

            {!onCreate && (
              <p className="nu-backend-notice" role="status">
                Account creation is not connected. Your form details will not be
                saved or sent.
              </p>
            )}

            <p className="nu-help">
              Inactive users cannot log in to the system.
            </p>
          </section>
        </div>
      </div>

      {/* Error message */}

      {error && (
        <div className="nu-error" role="alert">
          {error}
        </div>
      )}

      {/* Footer actions */}

      <footer className="nu-footer">
        <button
          type="button"
          className="nu-secondary"
          disabled={saving}
          onClick={onCancel}
        >
          <X size={18} />
          Cancel
        </button>

        <button type="submit" className="um-primary" disabled={saving}>
          <UserPlus size={18} />

          {saving ? 'Creating User...' : 'Create User'}
        </button>
      </footer>
    </form>
  );
}
