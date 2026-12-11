import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { probeRbacTier, type UserRole } from '../api/client';
import { useAuth } from '../context/AuthContext';

const TIERS: Array<{ tier: UserRole; label: string; description: string }> = [
  {
    tier: 'visitor',
    label: 'Visitor tier',
    description: 'Authenticated citizen session check'
  },
  {
    tier: 'subscriber',
    label: 'Subscriber tier',
    description: 'Seismic event email alert subscription access'
  },
  {
    tier: 'curator',
    label: 'Curator tier',
    description: 'Assessed building geocoding review and field photo tools'
  },
  {
    tier: 'admin',
    label: 'Admin tier',
    description: 'Dataset import, role assignment, and alert thresholds'
  }
];

interface ProbeState {
  status?: number;
  allowed?: boolean;
  checking?: boolean;
}

export function ProtectedPage() {
  const { user, loading, theme, toggleTheme, logout } = useAuth();
  const navigate = useNavigate();

  const [probes, setProbes] = useState<Partial<Record<UserRole, ProbeState>>>({});
  const [signingOut, setSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (loading) {
    return (
      <main className="page-narrow">
        <div className="surface-card loading-box" role="status">
          Verifying live session...
        </div>
      </main>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  async function handleProbe(tier: UserRole) {
    setErrorMessage(null);
    setProbes((prev) => ({ ...prev, [tier]: { checking: true } }));
    try {
      const result = await probeRbacTier(tier);
      setProbes((prev) => ({
        ...prev,
        [tier]: {
          checking: false,
          status: result.status,
          allowed: result.allowed
        }
      }));
    } catch (err) {
      setProbes((prev) => ({ ...prev, [tier]: { checking: false } }));
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Could not reach RBAC endpoint. Check your connection and try again.'
      );
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    setErrorMessage(null);
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Sign-out failed. Refresh and try again.'
      );
      setSigningOut(false);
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
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleSignOut}
            disabled={signingOut}
          >
            {signingOut ? 'Signing out...' : 'Sign out'}
          </button>
        </div>
      </header>

      <main className="page-wide">
        <section className="surface-card" aria-labelledby="protected-primary-heading">
          <h1 id="protected-primary-heading" className="heading-primary">
            Protected session &amp; role verification
          </h1>
          <p className="copy-secondary">
            Every request below verifies your opaque session cookie and current role directly against PostgreSQL 16.
          </p>

          {errorMessage ? (
            <div className="banner banner-danger" role="alert">
              <strong>Error:</strong> {errorMessage}
            </div>
          ) : null}

          <div className="session-summary">
            <span>
              Signed in as <strong data-testid="session-email">{user.email}</strong>
            </span>
            <span>
              Live role:{' '}
              <span className="role-badge" data-testid="session-role">
                {user.role}
              </span>
            </span>
          </div>
        </section>

        <section className="surface-card" aria-labelledby="rbac-checks-heading">
          <h2 id="rbac-checks-heading" className="heading-section">
            Live PostgreSQL RBAC checks
          </h2>
          <div className="probe-grid">
            {TIERS.map(({ tier, label, description }) => {
              const state = probes[tier];
              const statusClass =
                state?.status === undefined
                  ? 'probe-status probe-status-idle'
                  : state.allowed
                    ? 'probe-status probe-status-allowed'
                    : 'probe-status probe-status-denied';

              const statusText = state?.checking
                ? 'Checking...'
                : state?.status === undefined
                  ? 'Not checked yet'
                  : state.allowed
                    ? `Allowed · ${state.status} OK`
                    : `Denied · ${state.status} Forbidden`;

              return (
                <div key={tier} className="probe-card">
                  <div>
                    <h3 className="probe-title">{label}</h3>
                    <p className="copy-muted">{description}</p>
                  </div>
                  <p
                    className={statusClass}
                    data-testid={`probe-status-${tier}`}
                    aria-live="polite"
                  >
                    {statusText}
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => handleProbe(tier)}
                    disabled={Boolean(state?.checking)}
                  >
                    Check {tier} route
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
