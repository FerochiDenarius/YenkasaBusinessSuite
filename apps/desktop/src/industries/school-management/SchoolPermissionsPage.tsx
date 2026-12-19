import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Save, ShieldCheck } from 'lucide-react';
import { schoolRolesApi, type RoleDefinition } from '../../renderer/api';
import './school-permissions.css';

const modules = [
  { label: 'Students', key: 'students' },
  { label: 'Admissions', key: 'admissions' },
  { label: 'School Fees', key: 'school_fees' },
  { label: 'Attendance', key: 'attendance' },
  { label: 'Examinations', key: 'examinations' },
  { label: 'Timetable', key: 'timetable' },
  { label: 'Teachers & Staff', key: 'teachers' },
  { label: 'Classes', key: 'classes' },
  { label: 'Subjects', key: 'subjects' },
  { label: 'Grading', key: 'grading' },
] as const;
const actions = ['View', 'Create', 'Edit', 'Delete'] as const;
const specialPermissions = [
  {
    label: 'View school setup',
    key: 'school_setup_view',
    group: 'Administration',
  },
  {
    label: 'Manage school setup',
    key: 'school_setup_manage',
    group: 'Administration',
  },
  {
    label: 'Manage roles & permissions',
    key: 'school_roles_manage',
    group: 'Administration',
  },
  {
    label: 'Manage school user accounts',
    key: 'school_users_manage',
    group: 'Administration',
  },
  {
    label: 'View school dashboard',
    key: 'school_dashboard_view',
    group: 'General access',
  },
  {
    label: 'Access feedback & support',
    key: 'school_feedback_access',
    group: 'General access',
  },
  {
    label: 'View school reports',
    key: 'school_reports_view',
    group: 'Reporting',
  },
  {
    label: 'View financial reports',
    key: 'school_financial_reports',
    group: 'Financial',
  },
  { label: 'Configure class assessments', key: 'school_assessment_setup', group: 'Academic' },
  { label: 'Class Assessment Entry', key: 'school_assessment_entry', group: 'Academic' },
  { label: 'Review class assessments', key: 'school_assessment_review', group: 'Academic' },
  {
    label: 'Manage academic records',
    key: 'school_academic_records_manage',
    group: 'Academic',
  },
  {
    label: 'Manage fee assignments',
    key: 'school_fee_assignments_manage',
    group: 'Financial',
  },
  {
    label: 'Create school fee payments',
    key: 'school_payments_create',
    group: 'Financial',
  },
  {
    label: 'View school fee payments',
    key: 'school_payments_view',
    group: 'Financial',
  },
  {
    label: 'Reverse school fee payments',
    key: 'school_payments_reverse',
    group: 'Financial',
  },
  {
    label: 'Print school fee receipts',
    key: 'school_receipts_print',
    group: 'Financial',
  },
] as const;

function modulePermission(module: string, action: string) {
  return `${module}_${action.toLowerCase()}`;
}

export function SchoolPermissionsPage() {
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [draft, setDraft] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedRole = roles.find((role) => role.id === selectedRoleId);
  const savedPermissions = useMemo(
    () => [...(selectedRole?.permissions ?? [])].sort(),
    [selectedRole],
  );
  const dirty =
    JSON.stringify([...draft].sort()) !== JSON.stringify(savedPermissions);
  const protectedRole = !selectedRole?.editable || selectedRole?.protected;

  useEffect(() => {
    let active = true;
    schoolRolesApi
      .list()
      .then((loadedRoles) => {
        if (!active) return;
        setRoles(loadedRoles);
        setSelectedRoleId((current) => current || loadedRoles[0]?.id || '');
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : 'Unable to load school roles and permissions.',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setDraft(selectedRole?.permissions ?? []);
    setNotice('');
  }, [selectedRole]);

  const togglePermission = (permission: string) => {
    setDraft((current) =>
      current.includes(permission)
        ? current.filter((entry) => entry !== permission)
        : [...current, permission],
    );
    setError('');
    setNotice('');
  };

  const save = async () => {
    if (!selectedRole || protectedRole || !dirty || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await schoolRolesApi.updatePermissions(
        selectedRole.id,
        draft,
      );
      setRoles((current) =>
        current.map((role) => (role.id === updated.id ? updated : role)),
      );
      setNotice(
        'Permissions saved and applied to current accounts in this role.',
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Unable to save these permissions.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading)
    return <div className="um-empty">Loading school permissions…</div>;
  if (error && roles.length === 0)
    return (
      <div className="um-empty" role="alert">
        <AlertCircle size={36} />
        <h3>Permissions unavailable</h3>
        <p>{error}</p>
      </div>
    );

  return (
    <section className="sp-page" aria-labelledby="sp-title">
      <header className="sp-heading">
        <div className="sp-heading-icon">
          <ShieldCheck size={26} />
        </div>
        <div>
          <h2 id="sp-title">Roles &amp; Permissions</h2>
          <p>
            Configure access by role. Changes are enforced by the school API.
          </p>
        </div>
      </header>

      <div className="sp-role-card">
        <label className="sp-role-field">
          <span>Select role</span>
          <select
            value={selectedRoleId}
            onChange={(event) => {
              setSelectedRoleId(event.target.value);
              setError('');
            }}
          >
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </select>
        </label>
        <div className="sp-role-summary">
          <span>{selectedRole?.description}</span>
          <strong>{draft.length}</strong>
          <span>permissions selected</span>
        </div>
      </div>

      {protectedRole ? (
        <div className="sp-owner-notice" role="status">
          <ShieldCheck size={18} />
          <p>
            School Owner permissions are protected and cannot be changed here.
          </p>
        </div>
      ) : (
        <div className="sp-notice">
          <ShieldCheck size={18} />
          <p>
            Role changes apply to existing accounts in this role. Administrators
            can grant only permissions they already hold.
          </p>
        </div>
      )}

      <div className="sp-section-heading">
        <div>
          <h3>Module access</h3>
          <p>Choose the actions members of this role may perform.</p>
        </div>
      </div>
      <div className="sp-table-wrapper">
        <table className="sp-table">
          <thead>
            <tr>
              <th scope="col">Module</th>
              {actions.map((action) => (
                <th scope="col" key={action}>
                  {action}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {modules.map((module) => (
              <tr key={module.key}>
                <td>{module.label}</td>
                {actions.map((action) => {
                  const permission = modulePermission(module.key, action);
                  return (
                    <td key={permission}>
                      <input
                        type="checkbox"
                        aria-label={`${module.label}: ${action}`}
                        checked={draft.includes(permission)}
                        disabled={protectedRole}
                        onChange={() => togglePermission(permission)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="sp-section-heading">
        <div>
          <h3>Special permissions</h3>
          <p>Access for administrative, financial, and academic functions.</p>
        </div>
      </div>
      <div className="sp-special-grid">
        {(
          [
            'Administration',
            'General access',
            'Reporting',
            'Financial',
            'Academic',
          ] as const
        ).map((group) => (
          <article className="sp-special-card" key={group}>
            <h4>{group}</h4>
            {specialPermissions
              .filter((permission) => permission.group === group)
              .map((permission) => (
                <label className="sp-permission-row" key={permission.key}>
                  <span>{permission.label}</span>
                  <input
                    type="checkbox"
                    checked={draft.includes(permission.key)}
                    disabled={protectedRole}
                    onChange={() => togglePermission(permission.key)}
                  />
                </label>
              ))}
          </article>
        ))}
      </div>

      {error && (
        <p className="nu-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="sp-save-notice" role="status">
          <Check size={16} /> {notice}
        </p>
      )}
      <footer className="sp-footer">
        <button
          type="button"
          className="sp-secondary"
          disabled={!dirty || saving || protectedRole}
          onClick={() => setDraft(savedPermissions)}
        >
          Discard changes
        </button>
        <button
          type="button"
          className="sp-primary"
          disabled={!dirty || saving || protectedRole}
          onClick={() => void save()}
        >
          <Save size={16} />
          {saving ? 'Saving…' : 'Save permissions'}
        </button>
      </footer>
      <p className="sp-footer-note">
        Changes are recorded in the administrative activity log.
      </p>
    </section>
  );
}
