import { useState } from 'react';
import { Crown, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { ownerApi } from './api';
import type { OwnerSession } from '@yenkasa/contracts';
import { ProductLogo } from './ProductLogo';

export function OwnerLoginPage({
  onAuthenticated,
  variant = 'business',
}: {
  onAuthenticated: (session: OwnerSession) => void;
  variant?: 'business' | 'school';
}) {
  const [view, setView] = useState<'login' | 'recover'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const login = async () => {
    if (!username.trim() || !password) {
      setError('Enter the owner username or email and password.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const session = await ownerApi.login(username, password);
      sessionStorage.setItem('yenkasa-owner-session', session.token);
      sessionStorage.setItem('yenkasa-owner-session-data', JSON.stringify(session));
      window.dispatchEvent(new Event('yenkasa-owner-session-changed'));
      onAuthenticated(session);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Owner login failed.');
    } finally {
      setBusy(false);
    }
  };

  const recover = async () => {
    if (!recoveryCode.trim() || !newPassword || !confirmPassword) {
      setError('Enter your recovery code and complete both password fields.');
      return;
    }
    if (newPassword.length < 8) {
      setError('Your password must contain at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await ownerApi.recoverPassword(recoveryCode, newPassword);
      setRecoveryCode('');
      setNewPassword('');
      setConfirmPassword('');
      setPassword('');
      setView('login');
      setNotice(result.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Owner recovery failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="owner-login-page" aria-labelledby="owner-login-title">
      <div className="owner-login-card">
        <ProductLogo className="owner-login-product-logo" />
        <h2 id="owner-login-title">
          {view === 'recover'
            ? 'Recover Owner Account'
            : variant === 'school'
              ? 'School Administrator Login'
              : 'Owner Login'}
        </h2>
        <p>
          {view === 'recover'
            ? 'Use one of your saved, unused owner recovery codes. Each code works once on this installation.'
            : variant === 'school'
              ? 'Sign in to manage your school setup and administration.'
              : 'Authenticate to reopen Company Setup and owner-only controls.'}
        </p>
        {view === 'login' ? (
          <>
            <label className="login-field">
              Username or Email
              <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" />
            </label>
            <label className="login-field">
              Password
              <span className="owner-password-field">
                <LockKeyhole size={17} />
                <input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" onKeyDown={(event) => { if (event.key === 'Enter') void login(); }} />
                <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((current) => !current)}>
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>
          </>
        ) : (
          <>
            <label className="login-field">
              Recovery code
              <input
                value={recoveryCode}
                onChange={(event) => setRecoveryCode(event.target.value)}
                autoComplete="one-time-code"
              />
            </label>
            <label className="login-field">
              New password
              <input
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
              />
            </label>
            <p className="security-help">Use at least 8 characters.</p>
            <label className="login-field">
              Confirm new password
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
              />
            </label>
            <button
              type="button"
              className="security-outline-button"
              onClick={() => setShowPassword((current) => !current)}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}{' '}
              {showPassword ? 'Hide Password' : 'Show Password'}
            </button>
          </>
        )}
        {error && <p className="login-error" role="alert">{error}</p>}
        {notice && <p className="school-auth-message" role="status">{notice}</p>}
        <button className="primary-button owner-login-submit" type="button" disabled={busy} onClick={() => void (view === 'login' ? login() : recover())}>
          <Crown size={17} />
          {busy ? 'Please wait…' : view === 'recover' ? 'Reset Password' : variant === 'school' ? 'Sign in to School Management' : 'Unlock Company Setup'}
        </button>
        <button
          type="button"
          className="security-outline-button"
          onClick={() => {
            setView((current) => current === 'login' ? 'recover' : 'login');
            setError('');
            setNotice('');
          }}
        >
          {view === 'login' ? 'Use Owner Recovery Code' : 'Back to Owner Login'}
        </button>
      </div>
    </section>
  );
}
