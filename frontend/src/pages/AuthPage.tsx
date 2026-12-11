import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

interface AuthPageProps {
  mode: 'login' | 'register';
}

export function AuthPage({ mode }: AuthPageProps) {
  const { user, loading, theme, toggleTheme, login, register } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!loading && user) {
    return <Navigate to="/protected" replace />;
  }

  const isRegister = mode === 'register';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      if (isRegister) {
        await register(email, password);
      } else {
        await login(email, password);
      }
      navigate('/protected', { replace: true });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Unable to complete authentication. Check your network and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <header className="topbar">
        <span className="topbar-brand">
          P39 Bucharest · Seismic risk &amp; real-time seismic events
        </span>
        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            Switch theme ({theme})
          </button>
        </div>
      </header>

      <main className="page-narrow">
        <section className="surface-card" aria-labelledby="auth-primary-heading">
          <h1 id="auth-primary-heading" className="heading-primary">
            {isRegister ? 'Create an account' : 'Sign in to your account'}
          </h1>
          <p className="copy-secondary">
            {isRegister
              ? 'Register to manage Bucharest seismic event alert subscriptions and citizen reports.'
              : 'Sign in to access Bucharest seismic event alerts, assessed building geocoding review, and role tools.'}
          </p>

          {errorMessage ? (
            <div className="banner banner-danger" role="alert">
              <strong>Action required:</strong> {errorMessage}
            </div>
          ) : null}

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <div className="form-field">
              <label className="form-label" htmlFor="auth-email">
                Email address
              </label>
              <input
                id="auth-email"
                className="form-input"
                type="email"
                name="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={submitting}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="auth-password">
                Password
              </label>
              <input
                id="auth-password"
                className="form-input"
                type="password"
                name="password"
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={submitting}
              />
              {isRegister ? (
                <p className="copy-muted">Use at least 8 characters.</p>
              ) : null}
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || loading}
            >
              {submitting
                ? isRegister
                  ? 'Creating account...'
                  : 'Signing in...'
                : isRegister
                  ? 'Create account'
                  : 'Sign in'}
            </button>
          </form>

          <p className="auth-footer">
            {isRegister ? (
              <>
                Already have an account?{' '}
                <Link className="text-link" to="/login">
                  Sign in
                </Link>
              </>
            ) : (
              <>
                Need an account?{' '}
                <Link className="text-link" to="/register">
                  Create an account
                </Link>
              </>
            )}
          </p>
        </section>
      </main>
    </div>
  );
}
