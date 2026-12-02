import { useState } from 'react';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { schoolAuthApi, type SchoolStaffSession } from '../../renderer/api';

export function SchoolStaffLogin({
  onAuthenticated,
}: {
  onAuthenticated: (session: SchoolStaffSession) => void | Promise<void>;
}) {
  const [view, setView] = useState<'login' | 'request' | 'reset'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const login = async () => {
    if (!username.trim() || !password) {
      setError('Enter your username or email and password.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const session = await schoolAuthApi.login(username, password);
      sessionStorage.setItem('yenkasa-school-session', JSON.stringify(session));
      await onAuthenticated(session);
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : 'School login failed.',
      );
    } finally {
      setBusy(false);
    }
  };

  const requestRecovery = async () => {
    if (!identifier.trim()) {
      setError('Enter your username or registered email address.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await schoolAuthApi.requestPasswordRecovery(identifier);
      setNotice(result.message);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to submit the recovery request.',
      );
    } finally {
      setBusy(false);
    }
  };

  const resetWithCode = async () => {
    if (!recoveryCode.trim() || !newPassword || !confirmPassword) {
      setError('Enter the recovery code and complete both password fields.');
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
      const result = await schoolAuthApi.resetPasswordWithRecoveryCode(
        recoveryCode,
        newPassword,
      );
      setPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setRecoveryCode('');
      setView('login');
      setNotice(result.message);
    } catch (resetError) {
      setError(
        resetError instanceof Error
          ? resetError.message
          : 'Unable to reset the password.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="owner-login-page">
      <div className="owner-login-card">
        <div className="owner-login-icon">
          <ShieldCheck size={30} />
        </div>
        <h2>
          {view === 'login'
            ? 'School Staff Login'
            : view === 'request'
              ? 'Request Password Recovery'
              : 'Reset Your Password'}
        </h2>
        <p>
          {view === 'login'
            ? 'Sign in with your authorized school account. A new device is activated after your credentials are verified.'
            : view === 'request'
              ? 'Submit a request for an administrator to verify. The response is the same whether or not an account is found.'
              : 'Enter the single-use recovery code provided by your administrator.'}
        </p>
        {view === 'login' ? (
          <>
            <label className="login-field">
              Username or Email
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
              />
            </label>
            <label className="login-field">
              Password
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void login();
                }}
              />
            </label>
          </>
        ) : view === 'request' ? (
          <label className="login-field">
            Username or registered email
            <input
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              autoComplete="username"
            />
          </label>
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
              <span className="owner-password-field">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowNewPassword((current) => !current)}
                >
                  {showNewPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>
            <p className="security-help">Use at least 8 characters.</p>
            <label className="login-field">
              Confirm new password
              <input
                type={showNewPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
              />
            </label>
          </>
        )}
        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="school-auth-message" role="status">
            {notice}
          </p>
        )}
        <button
          className="primary-button owner-login-submit"
          disabled={busy}
          onClick={() =>
            void (view === 'login'
              ? login()
              : view === 'request'
                ? requestRecovery()
                : resetWithCode())
          }
        >
          {busy
            ? 'Please wait…'
            : view === 'login'
              ? 'Sign in'
              : view === 'request'
                ? 'Request Password Reset'
                : 'Reset Password'}
        </button>
        {view === 'login' ? (
          <button
            className="security-outline-button"
            type="button"
            onClick={() => {
              setView('request');
              setError('');
              setNotice('');
            }}
          >
            Forgot Password?
          </button>
        ) : (
          <button
            className="security-outline-button"
            type="button"
            onClick={() => {
              setView('login');
              setError('');
              setNotice('');
            }}
          >
            Back to Staff Login
          </button>
        )}
        {view === 'login' && (
          <button
            className="security-outline-button"
            type="button"
            onClick={() => {
              setView('reset');
              setError('');
              setNotice('');
            }}
          >
            Use recovery code
          </button>
        )}
        {view === 'request' && (
          <button
            className="security-outline-button"
            type="button"
            onClick={() => {
              setView('reset');
              setError('');
              setNotice('');
            }}
          >
            I have a recovery code
          </button>
        )}
      </div>
    </section>
  );
}
