import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ApiError,
  fetchBuildingDetail,
  fetchReviewQueue,
  patchBuildingGeocode,
  type ReviewQueueItem,
  type ReviewQueueResponse
} from '../api/client';
import { CuratorLocationMap } from '../components/CuratorLocationMap';
import { Header } from '../components/Header';
import { RISK_CATEGORY_CONFIG, type CanonicalRiskKey } from '../constants/riskCategories';
import { useAuth } from '../context/AuthContext';

type QueueFilter = 'all' | 'geocode' | 'duplicate' | 'reviewed';

const PAGE_LIMIT = 25;

function formatReviewedAt(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('ro-RO', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(date);
}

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
  const [page, setPage] = useState<number>(1);
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [queueData, setQueueData] = useState<ReviewQueueResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [externalItem, setExternalItem] = useState<ReviewQueueItem | null>(null);
  const [loadingSiblingId, setLoadingSiblingId] = useState<string | null>(null);

  const queueListRef = useRef<HTMLDivElement | null>(null);

  const [latInput, setLatInput] = useState<string>('');
  const [lngInput, setLngInput] = useState<string>('');
  const [geocodeStatus, setGeocodeStatus] = useState<'confirmed' | 'rejected'>('confirmed');
  const [duplicateStatus, setDuplicateStatus] = useState<'none' | 'candidate' | 'confirmed_distinct'>('candidate');
  const [reviewNotes, setReviewNotes] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = searchInput.trim();
    const timer = window.setTimeout(() => {
      setDebouncedQuery((prev) => {
        if (prev !== trimmed) {
          setPage(1);
          setExternalItem(null);
          if (queueListRef.current) {
            queueListRef.current.scrollTop = 0;
          }
        }
        return trimmed;
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadQueue = useCallback(
    async (
      activeFilter: QueueFilter,
      activePage: number,
      activeQuery: string,
      signal?: AbortSignal
    ) => {
      if (!isAuthorized) return;
      setLoading(true);
      setLoadError(null);
      try {
        const data = await fetchReviewQueue(
          {
            filter: activeFilter,
            q: activeQuery || undefined,
            page: activePage,
            limit: PAGE_LIMIT
          },
          signal
        );
        if (data.items.length === 0 && activePage > 1 && data.total > 0) {
          const clampedPage = Math.max(1, Math.ceil(data.total / PAGE_LIMIT));
          setPage(clampedPage);
          return;
        }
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
    void loadQueue(filter, page, debouncedQuery, controller.signal);
    return () => controller.abort();
  }, [filter, page, debouncedQuery, loadQueue]);

  const handleFilterChange = (nextFilter: QueueFilter) => {
    setFilter(nextFilter);
    setPage(1);
    setExternalItem(null);
    setSaveMessage(null);
    if (queueListRef.current) {
      queueListRef.current.scrollTop = 0;
    }
  };

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    setExternalItem(null);
    setSaveMessage(null);
    if (queueListRef.current) {
      queueListRef.current.scrollTop = 0;
    }
  };

  const handleSelectDuplicateSibling = async (siblingId: string) => {
    setSaveMessage(null);
    setSaveError(null);
    const inCurrentPage = queueData?.items.find((item) => item.id === siblingId);
    if (inCurrentPage) {
      setExternalItem(null);
      setSelectedId(inCurrentPage.id);
      const cardEl = queueListRef.current?.querySelector<HTMLElement>(
        `[data-building-id="${siblingId}"]`
      );
      cardEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    setLoadingSiblingId(siblingId);
    try {
      const detail = await fetchBuildingDetail(siblingId);
      if (!detail) {
        setSaveError('Nu s-a putut încărca clădirea selectată din grupul de dubluri.');
        return;
      }
      const loadedItem: ReviewQueueItem = {
        ...detail.building,
        duplicateGroup: detail.duplicateGroup.map((d) => {
          const known = queueData?.items.find((q) => q.id === d.id);
          return {
            id: d.id,
            externalKey: d.externalKey,
            normalizedAddress: d.normalizedAddress,
            geocodeStatus: known?.geocodeStatus ?? '',
            geocodeConfidence: known?.geocodeConfidence ?? null
          };
        })
      };
      setExternalItem(loadedItem);
      setSelectedId(loadedItem.id);
    } catch {
      setSaveError('Nu s-a putut încărca clădirea selectată din grupul de dubluri.');
    } finally {
      setLoadingSiblingId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil((queueData?.total ?? 0) / PAGE_LIMIT));

  const queueMatch = queueData?.items.find((i) => i.id === selectedId);
  const activeItem: ReviewQueueItem | undefined =
    queueMatch ??
    (externalItem && externalItem.id === selectedId ? externalItem : undefined) ??
    queueData?.items[0];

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
      setExternalItem(null);
      await loadQueue(filter, page, debouncedQuery);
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
                onClick={() => handleFilterChange('all')}
              >
                Toate ({queueData?.summary.totalPending ?? 0})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'geocode'}
                className="curator-tab-btn"
                onClick={() => handleFilterChange('geocode')}
              >
                Geocodare ({queueData?.summary.geocodePending ?? 0})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'duplicate'}
                className="curator-tab-btn"
                onClick={() => handleFilterChange('duplicate')}
              >
                Candidați duplicat ({queueData?.summary.duplicateCandidates ?? 0})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'reviewed'}
                className="curator-tab-btn"
                onClick={() => handleFilterChange('reviewed')}
              >
                Verificate ({queueData?.summary.reviewed ?? 0})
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
                <button
                  type="button"
                  className="btn"
                  onClick={() => void loadQueue(filter, page, debouncedQuery)}
                >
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
            ) : queueData && queueData.items.length === 0 && !debouncedQuery && !searchInput ? (
              <section className="curator-panel">
                <p className="card-meta" style={{ margin: 0 }}>
                  {filter === 'reviewed'
                    ? 'Nu există încă clădiri verificate manual de curatori.'
                    : 'Toate clădirile evaluate și posibilele dubluri au fost verificate pentru acest filtru.'}
                </p>
              </section>
            ) : queueData ? (
              <div className="curator-grid">
                <section className="curator-panel curator-queue-panel" aria-label="Lista clădirilor din coadă">
                  <div className="curator-search-wrap">
                    <input
                      type="search"
                      className="curator-search-input"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Caută adresă sau cheie AMCCRS..."
                      aria-label="Caută adresă sau cheie AMCCRS"
                    />
                    {searchInput.length > 0 ? (
                      <button
                        type="button"
                        className="curator-search-clear"
                        aria-label="Șterge căutarea"
                        onClick={() => {
                          setSearchInput('');
                          setDebouncedQuery('');
                          setPage(1);
                          setExternalItem(null);
                        }}
                      >
                        ×
                      </button>
                    ) : null}
                  </div>

                  {queueData.items.length === 0 ? (
                    <p className="card-meta curator-empty-search">
                      Nicio clădire găsită pentru „{debouncedQuery || searchInput}”.
                    </p>
                  ) : (
                    <div className="curator-queue-list" ref={queueListRef}>
                      {queueData.items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          data-building-id={item.id}
                          className={
                            activeItem && item.id === activeItem.id
                              ? 'curator-queue-item selected'
                              : 'curator-queue-item'
                          }
                          onClick={() => {
                            setExternalItem(null);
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
                            {item.geocodeStatus === 'confirmed' ? (
                              <span className="curator-pill ok">Confirmată</span>
                            ) : item.geocodeStatus === 'rejected' ? (
                              <span className="curator-pill danger">Respinsă</span>
                            ) : item.geocodeConfidence !== null ? (
                              <span className="curator-pill warn num">
                                Încredere {item.geocodeConfidence.toFixed(2).replace('.', ',')}
                              </span>
                            ) : (
                              <span className="curator-pill danger">În așteptare</span>
                            )}
                            {item.duplicateStatus === 'candidate' ? (
                              <span className="curator-pill warn">Posibil duplicat</span>
                            ) : item.duplicateStatus === 'confirmed_distinct' ? (
                              <span className="curator-pill ok">Distincte</span>
                            ) : null}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {totalPages > 1 ? (
                    <nav className="curator-pagination" aria-label="Paginare coadă verificare">
                      <button
                        type="button"
                        className="btn curator-page-btn"
                        disabled={loading || page <= 1}
                        onClick={() => handlePageChange(page - 1)}
                      >
                        Înapoi
                      </button>
                      <span className="curator-page-info num">
                        Pagina {page} din {totalPages}
                      </span>
                      <button
                        type="button"
                        className="btn curator-page-btn"
                        disabled={loading || page >= totalPages}
                        onClick={() => handlePageChange(page + 1)}
                      >
                        Înainte
                      </button>
                    </nav>
                  ) : null}
                </section>

                {activeItem ? (
                <section className="curator-panel curator-detail-panel" aria-label="Detaliu verificare clădire">
                  <div className="curator-detail-header">
                    <div>
                      <h2 className="curator-detail-title">{activeItem.normalizedAddress}</h2>
                      <p className="card-meta" style={{ margin: 'var(--space-1) 0 0' }}>
                        Cheie AMCCRS: <strong className="num">{activeItem.externalKey}</strong> ·{' '}
                        {activeItem.sector}
                      </p>
                    </div>
                    <span
                      className={
                        activeItem.geocodeStatus === 'confirmed'
                          ? 'curator-pill ok num'
                          : activeItem.geocodeStatus === 'rejected'
                            ? 'curator-pill danger'
                            : 'curator-pill warn num'
                      }
                    >
                      {activeItem.geocodeStatus === 'confirmed'
                        ? 'Poziție confirmată'
                        : activeItem.geocodeStatus === 'rejected'
                          ? 'Poziție respinsă'
                          : activeItem.geocodeConfidence !== null
                            ? `Încredere geocodare: ${activeItem.geocodeConfidence.toFixed(2).replace('.', ',')}`
                            : 'Fără coordonate'}
                    </span>
                  </div>

                  {filter === 'reviewed' || Boolean(activeItem.reviewedAt) ? (
                    <div
                      className="curator-reviewed-box"
                      role="status"
                      aria-label="Decizie salvată de curator"
                    >
                      <div className="curator-reviewed-header">
                        <span className="curator-reviewed-title">Verificată de curator</span>
                        {formatReviewedAt(activeItem.reviewedAt) ? (
                          <span className="curator-reviewed-time num">
                            Verificată la {formatReviewedAt(activeItem.reviewedAt)}
                          </span>
                        ) : null}
                      </div>
                      <p className="curator-reviewed-note">
                        {activeItem.reviewNotes
                          ? activeItem.reviewNotes
                          : 'Fără note suplimentare salvate. Poți actualiza decizia sau notele mai jos.'}
                      </p>
                    </div>
                  ) : null}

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
                        <button
                          key={sib.id}
                          type="button"
                          className="curator-cluster-row curator-cluster-btn"
                          disabled={loadingSiblingId === sib.id}
                          onClick={() => void handleSelectDuplicateSibling(sib.id)}
                        >
                          <span>
                            <strong>{sib.externalKey}</strong> · {sib.normalizedAddress}
                          </span>
                          <span className="card-meta num">
                            {loadingSiblingId === sib.id
                              ? 'Se încarcă…'
                              : sib.geocodeConfidence !== null
                                ? sib.geocodeConfidence.toFixed(2).replace('.', ',')
                                : sib.geocodeStatus || 'Deschide →'}
                          </span>
                        </button>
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
                ) : (
                  <section className="curator-panel curator-detail-panel">
                    <p className="card-meta" style={{ margin: 0 }}>
                      Selectează o clădire din listă sau ajustează termenul de căutare.
                    </p>
                  </section>
                )}
              </div>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
