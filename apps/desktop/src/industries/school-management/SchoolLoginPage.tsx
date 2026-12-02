import { useEffect, useState } from 'react';
import type { OwnerSession } from '@yenkasa/contracts';
import type { SchoolStaffSession } from '../../renderer/api';
import { OwnerLoginPage } from '../../renderer/OwnerLoginPage';
import { SchoolStaffLogin } from './SchoolStaffLogin';

type LoginMode = 'owner' | 'staff';

export function SchoolLoginPage({
  initialMode = 'owner',
  message = '',
  onOwnerAuthenticated,
  onStaffAuthenticated,
}: {
  initialMode?: LoginMode;
  message?: string;
  onOwnerAuthenticated: (session: OwnerSession) => void;
  onStaffAuthenticated: (session: SchoolStaffSession) => void | Promise<void>;
}) {
  const [mode, setMode] = useState<LoginMode>(initialMode);
  useEffect(() => setMode(initialMode), [initialMode]);

  return (
    <div className="school-login-options">
      <nav className="um-tabs" role="tablist" aria-label="Choose account type">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'owner'}
          className={mode === 'owner' ? 'active' : ''}
          onClick={() => setMode('owner')}
        >
          Owner Login
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'staff'}
          className={mode === 'staff' ? 'active' : ''}
          onClick={() => setMode('staff')}
        >
          Staff Login
        </button>
      </nav>
      {message && (
        <p className="school-auth-message" role="alert">
          {message}
        </p>
      )}
      {mode === 'owner' ? (
        <OwnerLoginPage
          variant="school"
          onAuthenticated={onOwnerAuthenticated}
        />
      ) : (
        <SchoolStaffLogin onAuthenticated={onStaffAuthenticated} />
      )}
    </div>
  );
}
