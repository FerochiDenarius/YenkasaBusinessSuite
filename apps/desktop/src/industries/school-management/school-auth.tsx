import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { OwnerSession } from '@yenkasa/contracts';
import {
  ApiRequestError,
  ownerApi,
  schoolAuthApi,
  type SchoolStaffSession,
} from '../../renderer/api';
import './school-auth.css';

export type SchoolIdentity =
  | { kind: 'owner'; session: OwnerSession }
  | { kind: 'staff'; session: SchoolStaffSession }
  | null;

type StoredSchoolSession = {
  candidate: SchoolIdentity;
  ownerToken: string;
  staffSession: SchoolStaffSession | null;
  conflict: boolean;
};

type SchoolAuthContextValue = {
  identity: SchoolIdentity;
  owner: OwnerSession | null;
  staff: SchoolStaffSession | null;
  error: string;
  restoring: boolean;
  authenticateOwner: (session: OwnerSession) => Promise<void>;
  authenticateStaff: (session: SchoolStaffSession) => Promise<void>;
  updateStaffSession: (session: SchoolStaffSession) => void;
  signOut: () => Promise<void>;
  retryRestore: () => void;
  clearError: () => void;
};

const SchoolAuthContext = createContext<SchoolAuthContextValue | null>(null);

export const SCHOOL_PAGE_PERMISSIONS: Record<string, string> = {
  'School Setup': 'school_setup_view',
  Dashboard: 'school_dashboard_view',
  Students: 'students_view',
  Admissions: 'admissions_view',
  'Teachers & Staff': 'teachers_view',
  'School Fees': 'school_fees_view',
  Attendance: 'attendance_view',
  'Academic Reports': 'school_academic_reports_access',
  Examinations: 'examinations_view',
  Timetable: 'timetable_view',
  Reports: 'school_reports_view',
  Settings: 'admissions_view',
  'User Management': 'school_users_manage',
  'Feedback & Support': 'school_feedback_access',
};

function readStoredSchoolSession(): StoredSchoolSession {
  const ownerToken = sessionStorage.getItem('yenkasa-owner-session') ?? '';
  let ownerSession: OwnerSession | null = null;
  let staffSession: SchoolStaffSession | null = null;
  let conflict = false;

  try {
    ownerSession = JSON.parse(
      sessionStorage.getItem('yenkasa-owner-session-data') ?? 'null',
    ) as OwnerSession | null;
  } catch {
    conflict = true;
  }
  try {
    staffSession = JSON.parse(
      sessionStorage.getItem('yenkasa-school-session') ?? 'null',
    ) as SchoolStaffSession | null;
  } catch {
    conflict = true;
  }

  const validOwner =
    Boolean(ownerToken) &&
    Boolean(ownerSession?.token) &&
    ownerSession?.token === ownerToken;
  const validStaff = Boolean(staffSession?.token);
  if ((validOwner && validStaff) || (ownerToken && !validOwner)) {
    conflict = true;
  }
  if (conflict) {
    return { candidate: null, ownerToken, staffSession, conflict: true };
  }
  if (validOwner && ownerSession) {
    return {
      candidate: { kind: 'owner', session: ownerSession },
      ownerToken,
      staffSession: null,
      conflict: false,
    };
  }
  if (validStaff && staffSession) {
    return {
      candidate: { kind: 'staff', session: staffSession },
      ownerToken: '',
      staffSession,
      conflict: false,
    };
  }
  return { candidate: null, ownerToken, staffSession, conflict: false };
}

function clearStoredSessions() {
  sessionStorage.removeItem('yenkasa-owner-session');
  sessionStorage.removeItem('yenkasa-owner-session-data');
  sessionStorage.removeItem('yenkasa-school-session');
}

export function SchoolAuthProvider({ children }: { children: ReactNode }) {
  const [stored] = useState(readStoredSchoolSession);
  const [candidate, setCandidate] = useState<SchoolIdentity>(stored.candidate);
  const [identity, setIdentity] = useState<SchoolIdentity>(null);
  const [restoring, setRestoring] = useState(
    Boolean(stored.candidate || stored.conflict),
  );
  const [error, setError] = useState(
    stored.conflict
      ? 'Conflicting saved school sessions were found. Sign in again.'
      : '',
  );
  const restoreGeneration = useRef(0);
  const owner = identity?.kind === 'owner' ? identity.session : null;
  const staff = identity?.kind === 'staff' ? identity.session : null;
  const candidateToken = candidate?.session.token;

  useEffect(() => {
    if (!stored.conflict) {
      if (!stored.candidate && (stored.ownerToken || stored.staffSession)) {
        clearStoredSessions();
      }
      return;
    }

    let active = true;
    const revocations: Promise<unknown>[] = [];
    if (stored.ownerToken) {
      revocations.push(ownerApi.logout(stored.ownerToken));
    }
    if (stored.staffSession?.token) {
      revocations.push(schoolAuthApi.logout(stored.staffSession));
    }
    void Promise.allSettled(revocations).then((results) => {
      if (!active) return;
      clearStoredSessions();
      if (results.some((result) => result.status === 'rejected')) {
        setError(
          'Conflicting saved sessions were cleared locally, but one server session could not be revoked.',
        );
      }
      setRestoring(false);
    });
    return () => {
      active = false;
    };
  }, [stored]);

  useEffect(() => {
    if (!candidate || !candidateToken || stored.conflict) return undefined;
    let active = true;
    const generation = ++restoreGeneration.current;
    setRestoring(true);

    const handleRestoreFailure = (reason: unknown) => {
      if (!active || generation !== restoreGeneration.current) return;
      const revoked =
        reason instanceof ApiRequestError && [401, 403].includes(reason.status);
      if (revoked) {
        clearStoredSessions();
        setError(
          'Your saved school session has expired or been revoked. Sign in again.',
        );
      } else {
        setError(
          'The saved session could not be validated. Check the local service connection and sign in again.',
        );
      }
      setCandidate(null);
      setIdentity(null);
    };
    const finishRestore = () => {
      if (active && generation === restoreGeneration.current) {
        setRestoring(false);
      }
    };
    if (candidate.kind === 'owner') {
      void ownerApi
        .restore(candidate.session)
        .then((validated) => {
          if (!active || generation !== restoreGeneration.current) return;
          sessionStorage.setItem('yenkasa-owner-session', validated.token);
          sessionStorage.setItem(
            'yenkasa-owner-session-data',
            JSON.stringify(validated),
          );
          sessionStorage.removeItem('yenkasa-school-session');
          setIdentity({ kind: 'owner', session: validated });
          setCandidate(null);
          setError('');
        })
        .catch(handleRestoreFailure)
        .finally(finishRestore);
    } else {
      void schoolAuthApi
        .restore(candidate.session)
        .then((validated) => {
          if (!active || generation !== restoreGeneration.current) return;
          const restored = { ...candidate.session, ...validated };
          sessionStorage.setItem(
            'yenkasa-school-session',
            JSON.stringify(restored),
          );
          sessionStorage.removeItem('yenkasa-owner-session');
          sessionStorage.removeItem('yenkasa-owner-session-data');
          setIdentity({ kind: 'staff', session: restored });
          setCandidate(null);
          setError('');
        })
        .catch(handleRestoreFailure)
        .finally(finishRestore);
    }

    return () => {
      active = false;
    };
  }, [candidate, candidateToken, stored.conflict]);

  const authenticateOwner = useCallback(
    async (session: OwnerSession) => {
      const generation = ++restoreGeneration.current;
      let transitionError = '';
      if (staff) {
        try {
          await schoolAuthApi.logout(staff);
        } catch (reason) {
          transitionError =
            reason instanceof Error
              ? `Previous staff session could not be revoked: ${reason.message}`
              : 'Previous staff session could not be revoked.';
        }
      }
      if (generation !== restoreGeneration.current) return;
      clearStoredSessions();
      sessionStorage.setItem('yenkasa-owner-session', session.token);
      sessionStorage.setItem(
        'yenkasa-owner-session-data',
        JSON.stringify(session),
      );
      setIdentity({ kind: 'owner', session });
      setCandidate(null);
      setRestoring(false);
      setError(transitionError);
    },
    [staff],
  );

  const authenticateStaff = useCallback(async (session: SchoolStaffSession) => {
    const generation = ++restoreGeneration.current;
    const previousOwnerToken =
      sessionStorage.getItem('yenkasa-owner-session') ?? '';
    if (previousOwnerToken) {
      try {
        await ownerApi.logout(previousOwnerToken);
      } catch (reason) {
        setError(
          reason instanceof Error
            ? `Previous Owner session could not be revoked: ${reason.message}`
            : 'Previous Owner session could not be revoked.',
        );
      }
    }
    if (generation !== restoreGeneration.current) return;
    clearStoredSessions();
    sessionStorage.setItem('yenkasa-school-session', JSON.stringify(session));
    setIdentity({ kind: 'staff', session });
    setCandidate(null);
    setRestoring(false);
  }, []);

  const updateStaffSession = useCallback(
    (session: SchoolStaffSession) => {
      if (
        identity?.kind !== 'staff' ||
        identity.session.userId !== session.userId
      ) {
        return;
      }
      sessionStorage.setItem('yenkasa-school-session', JSON.stringify(session));
      setIdentity({ kind: 'staff', session });
    },
    [identity],
  );

  const signOut = useCallback(async () => {
    restoreGeneration.current += 1;
    let logoutError = '';
    try {
      if (identity?.kind === 'staff') {
        await schoolAuthApi.logout(identity.session);
      } else if (identity?.kind === 'owner') {
        await ownerApi.logout(identity.session.token);
      }
    } catch (reason) {
      logoutError =
        reason instanceof Error
          ? `Signed out locally; server session revocation failed: ${reason.message}`
          : 'Signed out locally; server session revocation failed.';
    }
    clearStoredSessions();
    setIdentity(null);
    setCandidate(null);
    setRestoring(false);
    setError(logoutError);
  }, [identity]);

  const retryRestore = useCallback(() => {
    const next = readStoredSchoolSession();
    if (next.conflict) {
      clearStoredSessions();
      setCandidate(null);
      setIdentity(null);
      setError('Conflicting saved sessions were cleared. Sign in again.');
      setRestoring(false);
      return;
    }
    setError('');
    setIdentity(null);
    setCandidate(next.candidate);
    setRestoring(Boolean(next.candidate));
  }, []);

  const clearError = useCallback(() => setError(''), []);
  const value = useMemo(
    () => ({
      identity,
      owner,
      staff,
      error,
      restoring,
      authenticateOwner,
      authenticateStaff,
      updateStaffSession,
      signOut,
      retryRestore,
      clearError,
    }),
    [
      identity,
      owner,
      staff,
      error,
      restoring,
      authenticateOwner,
      authenticateStaff,
      updateStaffSession,
      signOut,
      retryRestore,
      clearError,
    ],
  );

  return (
    <SchoolAuthContext.Provider value={value}>
      {children}
    </SchoolAuthContext.Provider>
  );
}

export function useSchoolAuth() {
  const context = useContext(SchoolAuthContext);
  if (!context) {
    throw new Error('useSchoolAuth must be used within SchoolAuthProvider');
  }
  return context;
}

export function hasSchoolPermission(
  identity: SchoolIdentity,
  permission: string,
): boolean {
  if (permission === 'school_exam_reports_access' || permission === 'school_terminal_reports_access') {
    // The HQ owner identity acts as the system administrator; only Headmaster
    // and Administrator staff accounts can open school-wide academic reports.
    const administrator = identity?.kind === 'owner' ||
      (identity?.kind === 'staff' && ['HEADMASTER', 'SCHOOL_ADMINISTRATOR'].includes(identity.session.role));
    const required = permission === 'school_terminal_reports_access'
      ? ['school_reports_view', 'examinations_view', 'attendance_view']
      : ['school_reports_view', 'examinations_view'];
    return Boolean(administrator && required.every(key => hasSchoolPermission(identity, key)));
  }
  if (permission === 'school_academic_reports_access') {
    return Boolean(identity && ['school_assessment_setup', 'school_assessment_review', 'school_assessment_entry', 'school_exam_reports_access', 'school_terminal_reports_access'].some(key => hasSchoolPermission(identity, key)));
  }
  if (identity?.kind === 'staff' && identity.session.role === 'TEACHER') {
    if (['school_reports_view', 'school_assessment_setup', 'school_assessment_review'].includes(permission)) return false;
  }
  if (['examinations_review', 'examinations_approve', 'examinations_publish'].includes(permission)) return identity?.kind === 'staff' && identity.session.role === 'HEADMASTER';
  if (identity?.kind === 'staff' && identity.session.role === 'HEADMASTER' && ['reports_view', 'examinations_view'].includes(permission)) return true;
  if (permission === 'owner_settings') return identity?.kind === 'owner';
  return (
    identity?.kind === 'owner' ||
    (identity?.kind === 'staff' &&
      identity.session.permissions.includes(permission))
  );
}

export function SchoolAuthenticationGuard({
  children,
}: {
  children: ReactNode;
}) {
  const { identity, restoring } = useSchoolAuth();
  if (restoring)
    return <div className="um-empty">Validating school session…</div>;
  return identity ? (
    children
  ) : (
    <SchoolAccessDenied message="Sign in to continue." />
  );
}

export function SchoolPermissionGuard({
  permission,
  children,
}: {
  permission: string;
  children: ReactNode;
}) {
  const { identity, restoring } = useSchoolAuth();
  if (restoring)
    return <div className="um-empty">Validating school session…</div>;
  return hasSchoolPermission(identity, permission) ? (
    children
  ) : (
    <SchoolAccessDenied message="Your account does not have permission to view this page." />
  );
}

export function SchoolAccessDenied({ message }: { message: string }) {
  return (
    <section className="school-access-denied" role="alert">
      <h2>Access denied</h2>
      <p>{message}</p>
    </section>
  );
}
