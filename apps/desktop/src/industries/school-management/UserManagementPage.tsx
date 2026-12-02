import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Search,
  Plus,
  Pencil,
  Power,
  Users,
  ShieldCheck,
  History,
  KeyRound,
} from 'lucide-react';
import { NEW_USER_ROLES, NewUserPage, type NewUserData } from './NewUserPage';

import './user-management.css';
import { SchoolPermissionsPage } from './SchoolPermissionsPage';
import { hasSchoolPermission, useSchoolAuth } from './school-auth';
import {
  schoolUsersApi,
  type SchoolPasswordRecoveryRequest,
  type SchoolUserAccount,
  type SchoolUserActivity,
} from '../../renderer/api';

type UserRole =
  | 'Headmaster'
  | 'Administrator'
  | 'Cashier'
  | 'Teacher'
  | 'Admissions Officer'
  | 'Accountant';

type SchoolUser = {
  id: string;
  fullName: string;
  username: string;
  role: string;
  status: 'Active' | 'Inactive';
  lastLogin: string;
};

type Tab = 'users' | 'permissions' | 'activity' | 'recovery';

const roles: UserRole[] = [
  'Headmaster',
  'Administrator',
  'Cashier',
  'Teacher',
  'Admissions Officer',
  'Accountant',
];

export function UserManagementPage() {
  const [activeTab, setActiveTab] = useState<Tab>('users');
  const { identity } = useSchoolAuth();
  const canManageRoles = hasSchoolPermission(identity, 'school_roles_manage');
  const canManageUsers = hasSchoolPermission(identity, 'school_users_manage');

  const [users, setUsers] = useState<SchoolUser[]>([]);
  const [showNewUser, setShowNewUser] = useState(false);
  const [editingUser, setEditingUser] = useState<SchoolUserAccount | null>(
    null,
  );
  const [editDraft, setEditDraft] = useState({
    fullName: '',
    email: '',
    phone: '',
    role: '',
    staffId: '',
    position: '',
    department: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [activity, setActivity] = useState<SchoolUserActivity[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState('');
  const [recoveryRequests, setRecoveryRequests] = useState<
    SchoolPasswordRecoveryRequest[]
  >([]);
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState<{
    username: string;
    code: string;
    expiresAt: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [busyUserId, setBusyUserId] = useState('');

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const accounts = await schoolUsersApi.list();
      const roleLabels: Record<string, UserRole> = {
        HEADMASTER: 'Headmaster',
        SCHOOL_ADMINISTRATOR: 'Administrator',
        TEACHER: 'Teacher',
        CASHIER: 'Cashier',
        ACCOUNTANT: 'Accountant',
        ADMISSIONS_OFFICER: 'Admissions Officer',
      };
      setUsers(
        accounts.map((account: SchoolUserAccount) => ({
          id: account.id,
          fullName: account.fullName,
          username: account.username,
          role: roleLabels[account.role] ?? account.role,
          status: account.active ? 'Active' : 'Inactive',
          lastLogin: account.lastLogin
            ? new Date(account.lastLogin).toLocaleString()
            : '',
        })),
      );
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : 'Unable to load school users.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (activeTab !== 'activity') return;
    let active = true;
    setActivityLoading(true);
    setActivityError('');
    schoolUsersApi
      .activity()
      .then((events) => {
        if (active) setActivity(events);
      })
      .catch((error: unknown) => {
        if (active)
          setActivityError(
            error instanceof Error
              ? error.message
              : 'Unable to load account activity.',
          );
      })
      .finally(() => {
        if (active) setActivityLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab]);

  const loadRecoveryRequests = useCallback(async () => {
    setRecoveryLoading(true);
    setRecoveryError('');
    try {
      setRecoveryRequests(await schoolUsersApi.recoveryRequests());
    } catch (error) {
      setRecoveryError(
        error instanceof Error
          ? error.message
          : 'Unable to load password recovery requests.',
      );
    } finally {
      setRecoveryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'recovery' && canManageUsers) {
      void loadRecoveryRequests();
    }
  }, [activeTab, canManageUsers, loadRecoveryRequests]);

  async function approveRecoveryRequest(item: SchoolPasswordRecoveryRequest) {
    if (
      !window.confirm(
        `Confirm you independently verified ${item.fullName}'s identity before issuing a reset code.`,
      )
    ) {
      return;
    }
    setRecoveryError('');
    setActionNotice('');
    try {
      const result = await schoolUsersApi.approveRecoveryRequest(item.id);
      setIssuedRecoveryCode({
        username: item.username,
        code: result.recoveryCode,
        expiresAt: result.expiresAt,
      });
      await loadRecoveryRequests();
    } catch (error) {
      setRecoveryError(
        error instanceof Error
          ? error.message
          : 'Unable to approve the recovery request.',
      );
    }
  }

  async function rejectRecoveryRequest(item: SchoolPasswordRecoveryRequest) {
    setRecoveryError('');
    try {
      await schoolUsersApi.rejectRecoveryRequest(item.id);
      await loadRecoveryRequests();
    } catch (error) {
      setRecoveryError(
        error instanceof Error
          ? error.message
          : 'Unable to reject the recovery request.',
      );
    }
  }

  async function createUser(data: NewUserData) {
    await schoolUsersApi.create({
      fullName: data.fullName,
      username: data.username,
      email: data.email,
      phone: data.phone,
      role: data.role,
      staffId: data.staffId,
      staffRecordId: data.staffRecordId ?? '',
      position: data.position,
      department: data.department,
      password: data.password,
      active: data.active,
    });
    await loadUsers();
  }

  async function toggleUserStatus(user: SchoolUser) {
    setBusyUserId(user.id);
    setActionError('');
    setActionNotice('');
    try {
      const updated = await schoolUsersApi.update(user.id, {
        active: user.status !== 'Active',
      });
      setUsers((previous) =>
        previous.map((item) =>
          item.id === updated.id
            ? { ...item, status: updated.active ? 'Active' : 'Inactive' }
            : item,
        ),
      );
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Unable to update user status.',
      );
    } finally {
      setBusyUserId('');
    }
  }

  async function beginEdit(userId: string) {
    setActionError('');
    setActionNotice('');
    try {
      const account = await schoolUsersApi.get(userId);
      setEditingUser(account);
      setEditDraft({
        fullName: account.fullName,
        email: account.email,
        phone: account.phone,
        role: account.role,
        staffId: account.staffId,
        position: account.position,
        department: account.department,
      });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Unable to load user details.',
      );
    }
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingUser) return;
    setSavingEdit(true);
    setActionError('');
    setActionNotice('');
    try {
      await schoolUsersApi.update(editingUser.id, {
        ...editDraft,
        staffRecordId: editingUser.staffRecordId,
      });
      setEditingUser(null);
      await loadUsers();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Unable to save user changes.',
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function submitPasswordReset() {
    if (!editingUser) return;
    if (resetPassword.length < 8) {
      setActionError('Password must contain at least 8 characters.');
      return;
    }
    setResetBusy(true);
    setActionError('');
    setActionNotice('');
    try {
      await schoolUsersApi.resetPassword(editingUser.id, resetPassword);
      setResetPassword('');
      setActionNotice(
        'Password reset successfully. The account must use the new password on its next login.',
      );
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Unable to reset the user password.',
      );
    } finally {
      setResetBusy(false);
    }
  }

  const filteredUsers = users.filter((user) => {
    const query = search.toLowerCase();

    const matchesSearch =
      user.fullName.toLowerCase().includes(query) ||
      user.username.toLowerCase().includes(query) ||
      user.role.toLowerCase().includes(query);

    const matchesRole = !roleFilter || user.role === roleFilter;

    const matchesStatus = !statusFilter || user.status === statusFilter;

    return matchesSearch && matchesRole && matchesStatus;
  });

  return (
    <section className="um-page">
      {/* Navigation tabs */}

      <nav className="um-tabs">
        <button
          className={activeTab === 'users' ? 'active' : ''}
          onClick={() => setActiveTab('users')}
        >
          <Users size={17} />
          Users
        </button>

        {canManageRoles && (
          <button
            type="button"
            className={activeTab === 'permissions' ? 'active' : ''}
            onClick={() => setActiveTab('permissions')}
          >
            <ShieldCheck size={17} />
            Roles & Permissions
          </button>
        )}

        {canManageUsers && (
          <button
            type="button"
            className={activeTab === 'recovery' ? 'active' : ''}
            onClick={() => setActiveTab('recovery')}
          >
            <KeyRound size={17} />
            Password Recovery
          </button>
        )}

        <button
          className={activeTab === 'activity' ? 'active' : ''}
          onClick={() => setActiveTab('activity')}
        >
          <History size={17} />
          Activity Log
        </button>
      </nav>

      {/* New User form */}

      {activeTab === 'users' && showNewUser && (
        <NewUserPage
          onCancel={() => setShowNewUser(false)}
          onCreate={createUser}
        />
      )}

      {activeTab === 'users' && editingUser && !showNewUser && (
        <form className="um-card nu-page" onSubmit={saveEdit}>
          <div className="nu-heading">
            <h2>Edit User Account</h2>
          </div>
          <div className="nu-grid">
            <div className="nu-column">
              <label>
                Full Name
                <input
                  required
                  maxLength={200}
                  value={editDraft.fullName}
                  onChange={(event) =>
                    setEditDraft((current) => ({
                      ...current,
                      fullName: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Username
                <input value={editingUser.username} disabled />
              </label>
              <label>
                Email
                <input
                  type="email"
                  maxLength={320}
                  value={editDraft.email}
                  onChange={(event) =>
                    setEditDraft((current) => ({
                      ...current,
                      email: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Phone
                <input
                  type="tel"
                  maxLength={50}
                  value={editDraft.phone}
                  onChange={(event) =>
                    setEditDraft((current) => ({
                      ...current,
                      phone: event.target.value,
                    }))
                  }
                />
              </label>
            </div>
            <div className="nu-column">
              <label>
                Role
                <select
                  required
                  value={editDraft.role}
                  onChange={(event) =>
                    setEditDraft((current) => ({
                      ...current,
                      role: event.target.value,
                    }))
                  }
                >
                  <option value="">Select role</option>
                  {NEW_USER_ROLES.map((role) => (
                    <option key={role.value} value={role.value}>
                      {role.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Staff ID
                <input
                  maxLength={120}
                  value={editDraft.staffId}
                  onChange={(event) =>
                    setEditDraft((current) => ({
                      ...current,
                      staffId: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Position
                <input
                  maxLength={120}
                  value={editDraft.position}
                  onChange={(event) =>
                    setEditDraft((current) => ({
                      ...current,
                      position: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Department
                <input
                  maxLength={120}
                  value={editDraft.department}
                  onChange={(event) =>
                    setEditDraft((current) => ({
                      ...current,
                      department: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Reset Password
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={resetPassword}
                  onChange={(event) => setResetPassword(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="nu-secondary"
                disabled={resetBusy || !resetPassword}
                onClick={() => void submitPasswordReset()}
              >
                {resetBusy ? 'Resetting…' : 'Reset Password'}
              </button>
            </div>
          </div>
          {actionError && (
            <p className="nu-error" role="alert">
              {actionError}
            </p>
          )}
          {actionNotice && (
            <p className="nu-help" role="status">
              {actionNotice}
            </p>
          )}
          <footer className="nu-footer">
            <button
              type="button"
              className="nu-secondary"
              disabled={savingEdit}
              onClick={() => setEditingUser(null)}
            >
              Cancel
            </button>
            <button type="submit" className="um-primary" disabled={savingEdit}>
              {savingEdit ? 'Saving…' : 'Save Changes'}
            </button>
          </footer>
        </form>
      )}

      {/* Users tab */}

      {activeTab === 'users' && !showNewUser && !editingUser && (
        <div className="um-card">
          <div className="um-heading">
            <div>
              <h2>School User Accounts</h2>
              <p>
                Manage staff accounts and access to the school management
                system.
              </p>
            </div>

            <button
              type="button"
              className="um-primary"
              onClick={() => setShowNewUser(true)}
            >
              <Plus size={18} />
              New User
            </button>
          </div>

          {/* Search and filters */}

          <div className="um-toolbar">
            <div className="um-search">
              <Search size={18} />

              <input
                placeholder="Search name, username or role..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">All Roles</option>

              {roles.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Status</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          {loadError && (
            <p className="nu-error" role="alert">
              {loadError}
            </p>
          )}
          {actionError && (
            <p className="nu-error" role="alert">
              {actionError}
            </p>
          )}

          {/* User accounts table */}

          <div className="um-table-wrapper">
            <table className="um-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last Login</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredUsers.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="um-user">
                        <div className="um-avatar">
                          {user.fullName
                            .split(' ')
                            .slice(0, 2)
                            .map((name) => name[0])
                            .join('')
                            .toUpperCase()}
                        </div>

                        <div>
                          <strong>{user.fullName}</strong>
                          <small>{user.username}</small>
                        </div>
                      </div>
                    </td>

                    <td>
                      <span className="um-role">{user.role}</span>
                    </td>

                    <td>
                      <span
                        className={`um-status ${
                          user.status === 'Active' ? 'active' : 'inactive'
                        }`}
                      >
                        {user.status}
                      </span>
                    </td>

                    <td>{user.lastLogin || 'Never'}</td>

                    <td>
                      <div className="um-actions">
                        <button
                          type="button"
                          title="Edit user"
                          aria-label="Edit user"
                          disabled={busyUserId === user.id}
                          onClick={() => void beginEdit(user.id)}
                        >
                          <Pencil size={17} />
                        </button>
                        <button
                          type="button"
                          title={
                            user.status === 'Active'
                              ? 'Deactivate user'
                              : 'Activate user'
                          }
                          aria-label={
                            user.status === 'Active'
                              ? 'Deactivate user'
                              : 'Activate user'
                          }
                          disabled={busyUserId === user.id}
                          onClick={() => void toggleUserStatus(user)}
                        >
                          <Power size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {!loading && filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={5}>
                      <div className="um-empty">
                        <Users size={40} />

                        <h3>No users found</h3>

                        <p>Create a school user account to get started.</p>
                      </div>
                    </td>
                  </tr>
                )}
                {loading && (
                  <tr>
                    <td colSpan={5}>Loading school user accounts…</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <footer className="um-footer">
            Showing {filteredUsers.length} of {users.length} users
          </footer>
        </div>
      )}

      {/* Roles and permissions tab */}

      {/* Roles and permissions tab */}

      {activeTab === 'permissions' && <SchoolPermissionsPage />}

      {activeTab === 'recovery' && canManageUsers && (
        <div className="um-card">
          <div className="um-heading">
            <div>
              <h2>Password Recovery Requests</h2>
              <p>
                Verify the staff member independently before approving. Recovery
                codes are shown once and expire after 15 minutes.
              </p>
            </div>
            <button
              type="button"
              className="um-primary"
              disabled={recoveryLoading}
              onClick={() => void loadRecoveryRequests()}
            >
              Refresh
            </button>
          </div>
          {recoveryError && (
            <p className="nu-error" role="alert">
              {recoveryError}
            </p>
          )}
          {issuedRecoveryCode && (
            <div className="um-card" role="status">
              <h3>Give this code directly to {issuedRecoveryCode.username}</h3>
              <p>
                It expires{' '}
                {new Date(issuedRecoveryCode.expiresAt).toLocaleString()}. Do not
                send it through Developer Console or include it in a report.
              </p>
              <code>{issuedRecoveryCode.code}</code>
            </div>
          )}
          <div className="um-table-wrapper">
            <table className="um-table">
              <thead>
                <tr>
                  <th>Staff member</th>
                  <th>Username</th>
                  <th>Role</th>
                  <th>Request date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {recoveryRequests.map((item) => (
                  <tr key={item.id}>
                    <td>{item.fullName}</td>
                    <td>{item.username}</td>
                    <td>{item.role.replace(/_/g, ' ')}</td>
                    <td>
                      {item.requestedAt
                        ? new Date(item.requestedAt).toLocaleString()
                        : '—'}
                    </td>
                    <td>{item.status}</td>
                    <td>
                      {item.status === 'PENDING' ? (
                        <div className="um-actions">
                          <button
                            type="button"
                            onClick={() => void approveRecoveryRequest(item)}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void rejectRecoveryRequest(item)}
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
                {!recoveryLoading && recoveryRequests.length === 0 && (
                  <tr>
                    <td colSpan={6}>
                      <div className="um-empty">
                        <KeyRound size={40} />
                        <h3>No recovery requests</h3>
                        <p>New staff requests will appear here.</p>
                      </div>
                    </td>
                  </tr>
                )}
                {recoveryLoading && (
                  <tr>
                    <td colSpan={6}>Loading password recovery requests…</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Activity log tab */}

      {activeTab === 'activity' && (
        <div className="um-card">
          <div className="um-heading">
            <div>
              <h2>User Activity Log</h2>

              <p>Monitor account activity and administrative changes.</p>
            </div>
          </div>

          {activityError && (
            <p className="nu-error" role="alert">
              {activityError}
            </p>
          )}
          <div className="um-table-wrapper">
            <table className="um-table">
              <thead>
                <tr>
                  <th>Activity</th>
                  <th>Responsible user</th>
                  <th>Account</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {activity.map((event) => (
                  <tr key={event.id}>
                    <td>
                      {event.action.replace(/^school_/, '').replace(/_/g, ' ')}
                    </td>
                    <td>{event.actorName}</td>
                    <td>{event.targetName || '—'}</td>
                    <td>
                      {event.createdAt
                        ? new Date(event.createdAt).toLocaleString()
                        : '—'}
                    </td>
                  </tr>
                ))}
                {!activityLoading && activity.length === 0 && (
                  <tr>
                    <td colSpan={4}>
                      <div className="um-empty">
                        <History size={40} />
                        <h3>No activity records</h3>
                        <p>Account events will appear here.</p>
                      </div>
                    </td>
                  </tr>
                )}
                {activityLoading && (
                  <tr>
                    <td colSpan={4}>Loading account activity…</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
