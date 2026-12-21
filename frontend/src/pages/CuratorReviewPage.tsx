import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ApiError,
  fetchReviewQueue,
  patchBuildingGeocode,
  type ReviewQueueItem,
  type ReviewQueueResponse
} from '../api/client';
import { CuratorLocationMap } from '../components/CuratorLocationMap';
import { Header } from '../components/Header';
import { RISK_CATEGORY_CONFIG, type CanonicalRiskKey } from '../constants/riskCategories';
import { useAuth } from '../context/AuthContext';

type QueueFilter = 'all' | 'geocode' | 'duplicate';

function getCuratorRiskBadge(raw: string): { label: string; color: string; textColor: string } {
  if (raw === 'urgency') {
    return {
      label: 'Urgență',
      color: RISK_CATEGORY_CONFIG.urgency.color,
      textColor: RISK_CATEGORY_CONFIG.urgency.badgeTextColor
    };
  }
  const key = (raw in RISK_CATEGORY_CONFIG ? raw : 'uncategorized') as CanonicalRiskKey;
  const cfg = RISK_CATEGORY_CONFIG[key];
  return {
    label: cfg.badgeLabel,
    color: cfg.color,
    textColor: cfg.badgeTextColor
  };
}

export function CuratorReviewPage() {
  const { user, loading: authLoading } = useAuth();
  const isAuthorized = Boolean(user && (user.role === 'curator' || user.role === 'admin'));

  const [filter, setFilter] = useState<QueueFilter>('all');
  const [queueData, setQueueData] = useState<ReviewQueueResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [latInput, setLatInput] = useState<string>('');
  const [lngInput, setLngInput] = useState<string>('');
  const [geocodeStatus, setGeocodeStatus] = useState<'confirmed' | 'rejected'>('confirmed');
  const [duplicateStatus, setDuplicateStatus] = useState<'none' | 'candidate' | 'confirmed_distinct'>('candidate');
  const [reviewNotes, setReviewNotes] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const loadQueue = useCallback(
    async (activeFilter: QueueFilter, signal?: AbortSignal) => {
      if (!isAuthorized) return;
      setLoading(true);
      setLoadError(null);
      try {
        const data = await fetchReviewQueue({ filter: activeFilter, page: 1, limit: 25 }, signal);
        setQueueData(data);
        setSelectedId((prev) => {
          if (prev && data.items.some((item) => item.id === prev)) {
            return prev;
          }
          return data.items[0]?.id ?? null;
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setLoadError('Nu s-a putut încărca lista de verificare. Reîncearcă.');
      } finally {
        setLoading(false);
      }
    },
    [isAuthorized]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadQueue(filter, controller.signal);
    return () => controller.abort();
  }, [filter, loadQueue]);

  const activeItem: ReviewQueueItem | undefined =
    queueData?.items.find((i) => i.id === selectedId) ?? queueData?.items[0];

  const needsGeocodeReview = activeItem
    ? activeItem.geocodeStatus === 'pending' ||
      activeItem.geocodeStatus === 'rejected' ||
      activeItem.lat === null ||
      activeItem.lng === null ||
      activeItem.geocodeConfidence === null ||
      activeItem.geocodeConfidence < 0.8
    : false;

  const hasDuplicateCandidate = activeItem
    ? activeItem.duplicateStatus === 'candidate'
    : false;

  const syncFormToItem = useCallback((item: ReviewQueueItem | undefined) => {
    if (!item) return;
    setLatInput(item.lat !== null ? String(item.lat) : '');
    setLngInput(item.lng !== null ? String(item.lng) : '');
    setGeocodeStatus(item.geocodeStatus === 'rejected' ? 'rejected' : 'confirmed');
    setDuplicateStatus(item.duplicateStatus ?? 'none');
    setReviewNotes(item.reviewNotes ?? '');
    setSaveError(null);
  }, []);

  useEffect(() => {
    syncFormToItem(activeItem);
  }, [activeItem, syncFormToItem]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    setSaving(true);
    setSaveError(null);
    setSaveMessage(null);

    const parsedLat = latInput.trim().length > 0 ? Number(latInput.trim()) : null;
    const parsedLng = lngInput.trim().length > 0 ? Number(lngInput.trim()) : null;

    if (
      geocodeStatus === 'confirmed' &&
      (parsedLat === null || parsedLng === null || Number.isNaN(parsedLat) || Number.isNaN(parsedLng))
    ) {
      setSaveError('Introdu coordonate valide în limitele Bucureștiului pentru a confirma poziția.');
      setSaving(false);
      return;
    }

    try {
      await patchBuildingGeocode(activeItem.id, {
        geocodeStatus,
        lat: parsedLat,
        lng: parsedLng,
        duplicateStatus: activeItem.duplicateGroupKey ? duplicateStatus : undefined,
        reviewNotes: reviewNotes.trim() || null
      });
      setSaveMessage(
        `Decizia pentru ${activeItem.externalKey} a fost salvată.`
      );
      await loadQueue(filter);
    } catch (err) {
      setSaveError(
        err instanceof ApiError
          ? err.message
          : 'Nu am putut salva decizia. Verifică datele introduse.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-container">
      <Header activeRoute="curator" />

      <main className="curator-shell">
        <div className="curator-header">
          <div>
            <h1 className="curator-title">Coada de verificare curatori</h1>
            <p className="curator-subtitle">
              Confirmare coordonate (încredere &lt;&nbsp;0,80 sau în așteptare) și verificarea posibilelor dubluri AMCCRS.
            </p>
          </div>

          {queueData ? (
            <div className="curator-summary" aria-label="Sumar coadă">
              <span className="curator-chip">
                Total de verificat: <strong className="num">{queueData.summary.totalPending}</strong>
              </span>
              <span className="curator-chip">
                Geocodare: <strong className="num">{queueData.summary.geocodePending}</strong>
              </span>
              <span className="curator-chip">
                Duplicate: <strong className="num">{queueData.summary.duplicateCandidates}</strong>
              </span>
            </div>
          ) : null}
        </div>

        {!authLoading && !isAuthorized ? (
          <section className="curator-panel">
            <h2 className="detail-address" style={{ marginTop: 0 }}>
              Acces restricționat curatorilor
            </h2>
            <p className="card-meta">
              Această secțiune este disponibilă exclusiv conturilor cu rol de curator sau administrator.
            </p>
            <div style={{ marginTop: 'var(--space-4)' }}>
              <Link to={user ? '/harta' : '/harta?auth=login'} className="btn btn-accent">
                {user ? 'Înapoi la hartă' : 'Autentifică-te'}
              </Link>
            </div>
          </section>
        ) : (
          <>
            <div className="curator-tabs" role="tablist" aria-label="Filtre coadă curatori">
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'all'}
                className="curator-tab-btn"
                onClick={() => setFilter('all')}
              >
                Toate ({queueData?.summary.totalPending ?? 0})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'geocode'}
                className="curator-tab-btn"
                onClick={() => setFilter('geocode')}
              >
                Geocodare ({queueData?.summary.geocodePending ?? 0})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'duplicate'}
                className="curator-tab-btn"
                onClick={() => setFilter('duplicate')}
              >
                Candidați duplicat ({queueData?.summary.duplicateCandidates ?? 0})
              </button>
            </div>

            {saveMessage ? (
              <div className="curator-banner ok" role="status" aria-live="polite">
                <span>{saveMessage}</span>
              </div>
            ) : null}

            {loadError ? (
              <div className="curator-banner danger" role="alert">
                <span>{loadError}</span>
                <button type="button" className="btn" onClick={() => void loadQueue(filter)}>
                  Reîncearcă
                </button>
              </div>
            ) : null}

            {loading && !queueData ? (
              <section className="curator-panel" aria-busy="true">
                <p className="card-meta" style={{ margin: 0 }}>
                  Se încarcă lista de verificare…
                </p>
              </section>
            ) : queueData && queueData.items.length === 0 ? (
              <section className="curator-panel">
                <p className="card-meta" style={{ margin: 0 }}>
                  Toate clădirile evaluate și posibilele dubluri au fost verificate pentru acest filtru.
                </p>
              </section>
            ) : activeItem ? (
              <div className="curator-grid">
                <section className="curator-panel" aria-label="Lista clădirilor din coadă">
                  <div className="curator-queue-list">
                    {queueData?.items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={
                          item.id === activeItem.id
                            ? 'curator-queue-item selected'
                            : 'curator-queue-item'
                        }
                        onClick={() => {
                          setSelectedId(item.id);
                          setSaveMessage(null);
                        }}
                      >
                        <div className="curator-queue-top">
                          <span className="curator-queue-addr">{item.normalizedAddress}</span>
                          {(() => {
                            const badge = getCuratorRiskBadge(item.riskCategory);
                            return (
                              <span
                                className="curator-pill"
                                style={{ backgroundColor: badge.color, color: badge.textColor }}
                              >
                                {badge.label}
                              </span>
                            );
                          })()}
                        </div>
                        <div className="curator-queue-meta">
                          <span>{item.sector}</span>
                          {item.geocodeConfidence !== null ? (
                            <span className="curator-pill warn num">
                              Încredere {item.geocodeConfidence.toFixed(2).replace('.', ',')}
                            </span>
                          ) : (
                            <span className="curator-pill danger">În așteptare</span>
                          )}
                          {item.duplicateStatus === 'candidate' ? (
                            <span className="curator-pill warn">Posibil duplicat</span>
                          ) : null}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="curator-panel curator-detail-panel" aria-label="Detaliu verificare clădire">
                  <div className="curator-detail-header">
                    <div>
                      <h2 className="curator-detail-title">{activeItem.normalizedAddress}</h2>
                      <p className="card-meta" style={{ margin: 'var(--space-1) 0 0' }}>
                        Cheie AMCCRS: <strong className="num">{activeItem.externalKey}</strong> ·{' '}
                        {activeItem.sector}
                      </p>
                    </div>
                    <span className="curator-pill warn num">
                      {activeItem.geocodeConfidence !== null
                        ? `Încredere geocodare: ${activeItem.geocodeConfidence.toFixed(2).replace('.', ',')}`
                        : 'Fără coordonate'}
                    </span>
                  </div>

                  {needsGeocodeReview || hasDuplicateCandidate ? (
                    <div
                      className="curator-reason-callout"
                      role="note"
                      aria-label="De ce necesită verificare"
                    >
                      <div className="curator-reason-title">De ce necesită verificare</div>
                      <ul className="curator-reason-list">
                        {needsGeocodeReview ? (
                          <li className="curator-reason-item">
                            <strong>Poziție nesigură pe hartă</strong> — Adresa nu a fost localizată
                            automat cu certitudine; verifică și poziționează pin-ul pe mini-hartă.
                          </li>
                        ) : null}
                        {hasDuplicateCandidate ? (
                          <li className="curator-reason-item">
                            <strong>Posibilă dublură AMCCRS</strong> — Există alte intrări similare
                            la aceeași adresă; verifică dacă sunt corpuri diferite sau aceeași
                            clădire.
                          </li>
                        ) : null}
                      </ul>
                    </div>
                  ) : null}

                  <div className="curator-compare-grid">
                    <div className="curator-compare-card">
                      <span className="detail-label">Adresă brută AMCCRS</span>
                      <div className="detail-value">{activeItem.rawAddress}</div>
                    </div>
                    <div className="curator-compare-card">
                      <span className="detail-label">Stradă &amp; interval normalizat</span>
                      <div className="detail-value">
                        {activeItem.normalizedStreet ?? activeItem.streetAddress}
                        {activeItem.numberStart !== null
                          ? ` · interval ${activeItem.numberStart}${activeItem.numberEnd && activeItem.numberEnd !== activeItem.numberStart ? `–${activeItem.numberEnd}` : ''}`
                          : ''}
                      </div>
                    </div>
                  </div>

                  {activeItem.duplicateGroup.length > 0 ? (
                    <div className="curator-cluster-box">
                      <span className="detail-label">
                        Posibile dubluri în lista AMCCRS (se păstrează ambele intrări)
                      </span>
                      {activeItem.duplicateGroup.map((sib) => (
                        <div key={sib.id} className="curator-cluster-row">
                          <span>
                            <strong>{sib.externalKey}</strong> · {sib.normalizedAddress}
                          </span>
                          <span className="card-meta num">
                            {sib.geocodeConfidence !== null
                              ? sib.geocodeConfidence.toFixed(2).replace('.', ',')
                              : sib.geocodeStatus}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <form className="curator-form-grid" onSubmit={(e) => void handleSubmit(e)}>
                    <div className="curator-field full">
                      <CuratorLocationMap
                        lat={
                          latInput.trim().length > 0 && Number.isFinite(Number(latInput.trim()))
                            ? Number(latInput.trim())
                            : null
                        }
                        lng={
                          lngInput.trim().length > 0 && Number.isFinite(Number(lngInput.trim()))
                            ? Number(lngInput.trim())
                            : null
                        }
                        addressLabel={activeItem.normalizedAddress}
                        onChangeCoords={(nextLat, nextLng) => {
                          setLatInput(String(nextLat));
                          setLngInput(String(nextLng));
                          setSaveError(null);
                        }}
                      />
                    </div>
                    <div className="curator-field">
                      <label className="detail-label" htmlFor="curator-lat">
                        Latitudine (București)
                      </label>
                      <input
                        id="curator-lat"
                        className="input num"
                        type="text"
                        value={latInput}
                        onChange={(e) => setLatInput(e.target.value)}
                        placeholder="44.43612"
                      />
                    </div>
                    <div className="curator-field">
                      <label className="detail-label" htmlFor="curator-lng">
                        Longitudine (București)
                      </label>
                      <input
                        id="curator-lng"
                        className="input num"
                        type="text"
                        value={lngInput}
                        onChange={(e) => setLngInput(e.target.value)}
                        placeholder="26.10184"
                      />
                    </div>
                    <div className="curator-field">
                      <label className="detail-label" htmlFor="curator-geo-status">
                        Decizie geocodare
                      </label>
                      <select
                        id="curator-geo-status"
                        className="select"
                        value={geocodeStatus}
                        onChange={(e) =>
                          setGeocodeStatus(e.target.value as 'confirmed' | 'rejected')
                        }
                      >
                        <option value="confirmed">
                          Confirmată — Afișează pe hartă (poziționare manuală)
                        </option>
                        <option value="rejected">Respinsă — Nu afișa pe hartă</option>
                      </select>
                    </div>

                    {activeItem.duplicateGroupKey ? (
                      <div className="curator-field">
                        <label className="detail-label" htmlFor="curator-dup-status">
                          Rezoluție duplicat
                        </label>
                        <select
                          id="curator-dup-status"
                          className="select"
                          value={duplicateStatus}
                          onChange={(e) =>
                            setDuplicateStatus(
                              e.target.value as 'none' | 'candidate' | 'confirmed_distinct'
                            )
                          }
                        >
                          <option value="candidate">În așteptare — Necesită verificare</option>
                          <option value="confirmed_distinct">
                            Clădiri distincte — Confirmă separat
                          </option>
                        </select>
                      </div>
                    ) : null}

                    <div className="curator-field full">
                      <label className="detail-label" htmlFor="curator-notes">
                        Note curator
                      </label>
                      <textarea
                        id="curator-notes"
                        className="textarea"
                        value={reviewNotes}
                        onChange={(e) => setReviewNotes(e.target.value)}
                        rows={3}
                      />
                    </div>

                    {saveError ? (
                      <div className="curator-field full">
                        <div className="curator-banner danger" role="alert">
                          <span>{saveError}</span>
                        </div>
                      </div>
                    ) : null}

                    <div className="curator-form-actions">
                      <button
                        type="button"
                        className="btn"
                        onClick={() => syncFormToItem(activeItem)}
                        disabled={saving}
                      >
                        Resetează
                      </button>
                      <button type="submit" className="btn btn-accent" disabled={saving}>
                        {saving ? 'Se salvează…' : 'Salvează decizia'}
                      </button>
                    </div>
                  </form>
                </section>
              </div>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
