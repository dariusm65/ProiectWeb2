import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, saveAlertPreferences } from '../api/client';
import { useAuth } from '../context/AuthContext';

export interface AlertModalProps {
  initialTab?: 'register' | 'login';
  onClose: () => void;
  onSuccess: () => void;
  onOpenPreferences: () => void;
}

export function AlertModal({
  initialTab = 'register',
  onClose,
  onSuccess,
  onOpenPreferences
}: AlertModalProps) {
  const { user, login, register } = useAuth();
  const [tab, setTab] = useState<'register' | 'login'>(initialTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sector, setSector] = useState('all');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const modalRef = useRef<HTMLDivElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    emailInputRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !modalRef.current) return;
      const focusable = modalRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [onClose]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (tab === 'register') {
        await register(email.trim(), password);
        saveAlertPreferences({ sector, thresholdRule: 'felt_or_5' });
      } else {
        await login(email.trim(), password);
      }
      onSuccess();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Nu am putut procesa cererea. Încearcă din nou.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="alert-dialog-title"
      >
        <div className="modal-head">
          <h2 id="alert-dialog-title" className="modal-title">
            Primește alerte la cutremur
          </h2>
          <button type="button" className="close-btn" aria-label="Închide" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="tabs" role="tablist">
          <button
            type="button"
            className={tab === 'register' ? 'tab active' : 'tab'}
            role="tab"
            aria-selected={tab === 'register'}
            onClick={() => {
              setTab('register');
              setError(null);
            }}
          >
            Cont nou
          </button>
          <button
            type="button"
            className={tab === 'login' ? 'tab active' : 'tab'}
            role="tab"
            aria-selected={tab === 'login'}
            onClick={() => {
              setTab('login');
              setError(null);
            }}
          >
            Am deja cont
          </button>
        </div>

        <p className="modal-desc">
          Primești email când are loc un cutremur{' '}
          <span style={{ whiteSpace: 'nowrap' }}>≥&nbsp;5,0&nbsp;ML</span> în Vrancea sau resimțit
          în București, pentru sectorul ales.
        </p>

        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="alert-email">Email</label>
            <input
              ref={emailInputRef}
              id="alert-email"
              type="email"
              placeholder="nume@exemplu.ro"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>

          <div className="field">
            <label htmlFor="alert-password">Parolă</label>
            <input
              id="alert-password"
              type="password"
              placeholder="Minim 8 caractere"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              maxLength={128}
              autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
            />
          </div>

          {tab === 'register' && (
            <div className="field">
              <label htmlFor="alert-sector">Sector</label>
              <select
                id="alert-sector"
                value={sector}
                onChange={(e) => setSector(e.target.value)}
              >
                <option value="all">Toate sectoarele (1–6)</option>
                <option value="1">Sector 1</option>
                <option value="2">Sector 2</option>
                <option value="3">Sector 3</option>
                <option value="4">Sector 4</option>
                <option value="5">Sector 5</option>
                <option value="6">Sector 6</option>
              </select>
            </div>
          )}

          <button type="submit" className="submit-btn" disabled={submitting}>
            {submitting
              ? 'Se procesează...'
              : tab === 'register'
                ? 'Activează alertele'
                : 'Intră în cont'}
          </button>
        </form>

        <div className="modal-footer">
          <span style={{ color: 'var(--color-text-secondary)' }}>
            {user !== null ? `Autentificat: ${user.email}` : 'Poți modifica oricând preferințele'}
          </span>
          {user !== null ? (
            <button type="button" onClick={onOpenPreferences}>
              Preferințe și parolă →
            </button>
          ) : (
            tab === 'register' && (
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError(null);
                }}
              >
                Ai cont? Intră în cont →
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
