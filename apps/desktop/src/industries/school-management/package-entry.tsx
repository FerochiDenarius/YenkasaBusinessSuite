import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { OwnerSession } from '@yenkasa/contracts';
import { SchoolManagementApp } from './SchoolManagementApp';
import '../../renderer/styles.css';
import './admission-page.css';

function SchoolPackageRoot() {
  const [session, setSession] = useState<OwnerSession | null>(() => {
    try { return JSON.parse(sessionStorage.getItem('yenkasa-owner-session-data') ?? 'null') as OwnerSession | null; }
    catch { return null; }
  });
  return <SchoolManagementApp ownerSession={session} onAuthenticated={(value) => setSession(value)} onLogout={() => { sessionStorage.removeItem('yenkasa-owner-session'); sessionStorage.removeItem('yenkasa-owner-session-data'); setSession(null); }} />;
}

createRoot(document.getElementById('root')!).render(<SchoolPackageRoot />);
