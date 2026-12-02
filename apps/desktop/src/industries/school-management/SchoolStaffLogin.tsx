import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { schoolAuthApi, type SchoolStaffSession } from '../../renderer/api';

export function SchoolStaffLogin({
  onAuthenticated,
}: {
  onAuthenticated: (session: SchoolStaffSession) => void | Promise<void>;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const login = async () => {
    if (!username.trim() || !password) {
      setError('Enter your username or email and password.');
      return;
    }
    setBusy(true);
    setError('');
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

  return (
    <section className="owner-login-page">
      <div className="owner-login-card">
        <div className="owner-login-icon">
          <ShieldCheck size={30} />
        </div>
        <h2>School Staff Login</h2>
        <p>
          Sign in with your authorized school account. A new device is activated
          after your credentials are verified.
        </p>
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
        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}
        <button
          className="primary-button owner-login-submit"
          disabled={busy}
          onClick={() => void login()}
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </div>
    </section>
  );
}
