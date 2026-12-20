import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  deactivateMySubscription,
  fetchMySubscription,
  getAlertPreferences,
  saveAlertPreferences,
  saveMySubscription,
  type AlertPreferences
} from '../api/client';
import { useAuth } from '../context/AuthContext';

export interface AlertPreferencesModalProps {
  onClose: () => void;
}

export function AlertPreferencesModal({ onClose }: AlertPreferencesModalProps) {
  const { user, logout, refreshSession } = useAuth();
  const [initialPrefs] = useState<AlertPreferences>(() => getAlertPreferences());
  const [sector, setSector] = useState(initialPrefs.sector);
  const [thresholdRule, setThresholdRule] = useState<AlertPreferences['thresholdRule']>(
    initialPrefs.thresholdRule
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const modalRef = useRef<HTMLDivElement>(null);
  const sectorSelectRef = useRef<HTMLSelectElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    sectorSelectRef.current?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onCloseRef.current();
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
  }, []);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    fetchMySubscription(controller.signal)
      .then((res) => {
        if (!res.subscription) return;
        const sub = res.subscription;
        const nextSector = sub.isActive ? sub.preferredSector : 'none';
        const nextRule: AlertPreferences['thresholdRule'] =
          sub.minMagnitude <= 4.5 && !sub.notifyFeltInBucharest ? 'ro_4_5' : 'felt_or_5';
        setSector(nextSector);
        setThresholdRule(nextRule);
        saveAlertPreferences({ sector: nextSector, thresholdRule: nextRule });
      })
      .catch(() => {
        // Fallback to local preferences if offline
      });
    return () => controller.abort();
  }, [user]);

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    saveAlertPreferences({ sector, thresholdRule });
    if (user) {
      setSaving(true);
      try {
        if (sector === 'none') {
          await deactivateMySubscription();
        } else {
          const validSector = (
            sector === 'all' || ['1', '2', '3', '4', '5', '6'].includes(sector) ? sector : 'all'
          ) as 'all' | '1' | '2' | '3' | '4' | '5' | '6';
          await saveMySubscription({
            preferredSector: validSector,
            minMagnitude: thresholdRule === 'ro_4_5' ? 4.5 : 5.0,
            notifyFeltInBucharest: thresholdRule === 'felt_or_5',
            isActive: true
          });
          await refreshSession();
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Nu am putut salva preferințele pe server.'
        );
        setSaving(false);
        return;
      } finally {
        setSaving(false);
      }
    }
    setSavedNotice(
      sector === 'none'
        ? 'Alertele au fost dezactivate.'
        : 'Preferințele au fost salvate.'
    );
  }

  async function handleDeactivate() {
    setErrorMsg(null);
    setSector('none');
    saveAlertPreferences({ sector: 'none', thresholdRule });
    if (user) {
      setSaving(true);
      try {
        await deactivateMySubscription();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Nu am putut dezactiva alertele.');
        setSaving(false);
        return;
      } finally {
        setSaving(false);
      }
    }
    setSavedNotice('Alertele au fost dezactivate.');
  }

  async function handleLogout() {
    await logout();
    onClose();
  }

  const isDisabled = sector === 'none';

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
        aria-labelledby="prefs-title"
      >
        <div className="modal-head">
          <h2 id="prefs-title" className="modal-title">
            Preferințe alerte
          </h2>
          <button type="button" className="close-btn" aria-label="Închide" onClick={onClose}>
            ×
          </button>
        </div>

        <span
          className="confirm-pill"
          role="status"
          style={
            isDisabled
              ? {
                  background: 'var(--color-bg-elevated)',
                  color: 'var(--color-text-secondary)'
                }
              : undefined
          }
        >
          {savedNotice ??
            (isDisabled
              ? 'Alerte dezactivate'
              : `Alerte active · ${user?.email ?? 'Cont conectat'}`)}
        </span>

        <p className="modal-desc">
          Alege sectorul și pragul pentru notificările pe email la cutremurele din România.
        </p>

        <form onSubmit={(e) => void handleSave(e)}>
          {errorMsg ? (
            <p className="modal-desc" role="alert" style={{ color: 'var(--color-status-danger-fg)' }}>
              {errorMsg}
            </p>
          ) : null}
          <div className="field">
            <label htmlFor="pref-sector">Sector preferat</label>
            <select
              ref={sectorSelectRef}
              id="pref-sector"
              value={sector}
              onChange={(e) => {
                setSector(e.target.value);
                setSavedNotice(null);
              }}
            >
              <option value="1">Sector 1</option>
              <option value="all">Toate sectoarele (1–6)</option>
              <option value="2">Sector 2</option>
              <option value="3">Sector 3</option>
              <option value="4">Sector 4</option>
              <option value="5">Sector 5</option>
              <option value="6">Sector 6</option>
              <option value="none">Alerte dezactivate</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="pref-rule">Când primești email</label>
            <select
              id="pref-rule"
              value={thresholdRule}
              onChange={(e) => {
                setThresholdRule(e.target.value as AlertPreferences['thresholdRule']);
                setSavedNotice(null);
              }}
            >
              <option value="felt_or_5">≥&nbsp;5,0&nbsp;ML sau resimțit în București</option>
              <option value="ro_4_5">≥&nbsp;4,5&nbsp;ML în România</option>
            </select>
          </div>

          <button type="submit" className="submit-btn" disabled={saving}>
            {saving ? 'Se salvează...' : 'Salvează preferințele'}
          </button>
        </form>

        <div className="modal-footer">
          <button type="button" onClick={() => void handleDeactivate()} disabled={saving}>
            Dezactivează alertele
          </button>
          <button type="button" onClick={() => void handleLogout()}>
            Ieși din cont
          </button>
        </div>
      </div>
    </div>
  );
}
