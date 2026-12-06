import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Laptop, LogOut, ShieldCheck } from 'lucide-react';
import {
  schoolAuthApi,
  type SchoolActivationSession,
  type SchoolDeviceStatus,
} from '../../renderer/api';
import { ProductLogo } from '../../renderer/ProductLogo';

// Compatibility re-export: existing imports keep working while login and activation
// remain separate components with separate responsibilities.
export { SchoolStaffLogin } from './SchoolStaffLogin';

export function SchoolDeviceActivation({
  session,
  onActivated,
  onLogout,
}: {
  session: SchoolActivationSession;
  onActivated: () => void;
  onLogout: () => void;
}) {
  const [status, setStatus] = useState<SchoolDeviceStatus | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [enrollmentToken, setEnrollmentToken] = useState('');
  const sessionRef = useRef(session);
  const onActivatedRef = useRef(onActivated);
  const activationDeliveredRef = useRef(false);
  sessionRef.current = session;
  onActivatedRef.current = onActivated;

  useEffect(() => {
    let cancelled = false;
    activationDeliveredRef.current = false;
    setError('');
    setStatus(null);
    setMessage('');
    setEnrollmentToken('');
    schoolAuthApi.activationStatus(sessionRef.current)
      .then((value) => {
        if (cancelled) return;
        setStatus(value);
        if (value.dashboardAllowed && !activationDeliveredRef.current) {
          activationDeliveredRef.current = true;
          onActivatedRef.current();
        }
      })
      .catch((statusError) => {
        if (!cancelled) {
          setError(statusError instanceof Error ? statusError.message : 'Device information is unavailable.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [session.companyId, session.token]);

  const activate = async () => {
    if (busy || !status || status.revoked) return;
    const activatingSession = sessionRef.current;
    setBusy(true);
    setError('');
    try {
      const result = await schoolAuthApi.activate(activatingSession, 'School Workstation', status.registered ? '' : enrollmentToken.trim());
      if (sessionRef.current.token !== activatingSession.token) return;
      setEnrollmentToken('');
      setMessage(result.message);
      const refreshed = await schoolAuthApi.activationStatus(activatingSession);
      if (sessionRef.current.token !== activatingSession.token) return;
      setStatus(refreshed);
      if (result.dashboardAllowed && refreshed.dashboardAllowed && !activationDeliveredRef.current) {
        activationDeliveredRef.current = true;
        onActivatedRef.current();
      }
    } catch (activationError) {
      setError(activationError instanceof Error ? activationError.message : 'Device activation failed.');
    } finally {
      setBusy(false);
    }
  };

  const info = status?.deviceInformation;
  const accountOnly = Boolean(status?.registered && !status.revoked && !status.dashboardAllowed);
  return (
    <section className="school-device-activation">
      <header><ProductLogo className="school-device-product-logo" /><div><strong>YenkasaBusinessSuite</strong><span>School Management</span></div><b><Laptop size={18} /> First Time Login – Device Activation</b></header>
      <main>
        <div className="school-device-hero"><Laptop size={64} /><CheckCircle2 /><h1>{accountOnly ? 'Activate Your Account on This Device' : 'Activate This Device'}</h1><p>{accountOnly ? 'This computer is already registered. Confirm activation for your school account to continue.' : 'Register and activate this installation for secure school access and Developer Console support.'}</p></div>
        <section className="school-device-card">
          <h2>Detected Device Information <small>(Auto-captured)</small></h2>
          <dl>
            <div><dt>Device Name</dt><dd>{info?.hostname || 'Detecting…'}</dd></div>
            <div><dt>Device ID</dt><dd>{info?.installation_id || status?.installationId || 'Detecting…'}</dd></div>
            <div><dt>Operating System</dt><dd>{info ? `${info.operating_system} ${info.operating_system_version}` : 'Detecting…'}</dd></div>
            <div><dt>Architecture</dt><dd>{info?.architecture || 'Detecting…'}</dd></div>
            <div><dt>MAC Address</dt><dd>{info?.mac_address || 'Unavailable'}</dd></div>
            <div><dt>Local IP Address</dt><dd>{info?.local_ip_address || 'Unavailable'}</dd></div>
            <div><dt>Application</dt><dd>School Management {info?.application_version}</dd></div>
            <div><dt>Account</dt><dd>{session.fullName} – {session.role.replaceAll('_', ' ')}</dd></div>
          </dl>
          <div className="school-device-registration"><ShieldCheck /><span><strong>Developer Console Registration</strong><small>{status?.device?.registrationStatus || 'NOT REGISTERED'}</small></span></div>
          {!accountOnly && <><label>Enrollment token <input type="password" autoComplete="off" value={enrollmentToken} disabled={busy} onChange={event => setEnrollmentToken(event.target.value)} placeholder="Enter token issued by Yenkasa" /></label>
          <p>Enter a valid enrollment token for a new installation, or retry using existing installation credentials.</p></>}
          {accountOnly && <p>No new enrollment token is required. Your account will use the existing installation.</p>}
          {error && <p className="login-error">{error}</p>}
          {message && <p className="school-support-notice">{message}</p>}
          <footer><button className="button secondary" onClick={onLogout}><LogOut size={17} /> Cancel & Logout</button><button className="primary-button" disabled={busy || !status || status.revoked} onClick={() => void activate()}><ShieldCheck size={18} />{busy ? 'Activating…' : accountOnly ? 'Activate My Account' : 'Save & Activate Device'}</button></footer>
        </section>
      </main>
    </section>
  );
}