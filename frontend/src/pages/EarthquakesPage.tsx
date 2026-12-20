import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  fetchEarthquakeDetail,
  fetchEarthquakes,
  fetchEarthquakesStatus,
  fetchFeltReports,
  submitFeltReport,
  type EarthquakeDetailResponse,
  type EarthquakeItem,
  type FeltReportsResponse,
  type InfpFeedStatusResponse
} from '../api/client';
import { AlertModal } from '../components/AlertModal';
import { AlertPreferencesModal } from '../components/AlertPreferencesModal';
import { EarthquakeEpicenterMap } from '../components/EarthquakeEpicenterMap';
import { Header } from '../components/Header';
import { useAuth } from '../context/AuthContext';
import {
  formatDecimalRo,
  formatElapsedPhraseRo,
  formatShortInfpId
} from '../utils/formatters';

type FilterMode = 'all' | 'm4' | 'felt';
type SectorChoice = 'Sector 1' | 'Sector 2' | 'Sector 3' | 'Sector 4' | 'Sector 5' | 'Sector 6';

const INTENSITY_LABELS: Array<{ value: number; label: string }> = [
  { value: 1, label: 'Abia simțit' },
  { value: 2, label: 'Foarte slab' },
  { value: 3, label: 'Slab' },
  { value: 4, label: 'Moderat' },
  { value: 5, label: 'Puternic' },
  { value: 6, label: 'Foarte puternic' },
  { value: 7, label: 'Avarii ușoare' },
  { value: 8, label: 'Sever' },
  { value: 9, label: 'Distructiv' },
  { value: 10, label: 'Devastator' }
];

function haversineKmClient(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatOffsetFromRoot(rootIso: string, childIso: string): string {
  const diffMs = Math.max(0, new Date(childIso).getTime() - new Date(rootIso).getTime());
  const diffMins = Math.round(diffMs / 60_000);
  if (diffMins < 60) {
    return `+${diffMins} min`;
  }
  const diffHours = diffMs / 3_600_000;
  return `+${diffHours.toFixed(1).replace('.', ',')} h`;
}

function formatDateRo(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ro-RO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function magnitudeBadgeClass(mag: number): string {
  if (mag >= 5.0) return 'eq-mag-pill tabular';
  if (mag >= 4.0) return 'eq-mag-pill moderate tabular';
  return 'eq-mag-pill minor tabular';
}

export function EarthquakesPage() {
  const { id: routeEventId } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [authModalMode, setAuthModalMode] = useState<'auth' | 'prefs' | null>(null);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [events, setEvents] = useState<EarthquakeItem[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [feedStatus, setFeedStatus] = useState<InfpFeedStatusResponse | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(routeEventId ?? null);
  const [detail, setDetail] = useState<EarthquakeDetailResponse | null>(null);
  const [feltData, setFeltData] = useState<FeltReportsResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [intensity, setIntensity] = useState<number>(4);
  const [sector, setSector] = useState<SectorChoice>('Sector 3');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const eventsRef = useRef<EarthquakeItem[]>([]);
  eventsRef.current = events;
  const detailColumnRef = useRef<HTMLDivElement | null>(null);

  const selectEarthquake = useCallback(
    (targetId: string, scrollOnMobile = false) => {
      setSelectedId(targetId);
      navigate(`/cutremure/${encodeURIComponent(targetId)}`);
      if (scrollOnMobile && typeof window !== 'undefined' && window.innerWidth < 960) {
        window.requestAnimationFrame(() => {
          detailColumnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    },
    [navigate]
  );

  useEffect(() => {
    if (routeEventId) {
      setSelectedId(routeEventId);
    }
  }, [routeEventId]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchEarthquakesStatus(controller.signal)
      .then((status) => {
        if (!controller.signal.aborted) {
          setFeedStatus(status);
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setListLoading(true);
    setListError(null);

    const query =
      filterMode === 'm4'
        ? { minMagnitude: 4.0, limit: 50 }
        : filterMode === 'felt'
          ? { feltOnly: true, limit: 50 }
          : { limit: 50 };

    fetchEarthquakes(query, controller.signal)
      .then((res) => {
        setEvents(res.items);
        setSelectedId((prev) => {
          if (routeEventId) return routeEventId;
          if (prev && res.items.some((e) => e.id === prev || e.eventId === prev)) return prev;
          return res.items[0]?.id ?? null;
        });
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setListError(err instanceof Error ? err.message : 'Nu am putut încărca datele seismice.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setListLoading(false);
        }
      });

    return () => controller.abort();
  }, [filterMode, routeEventId]);

  const loadDetailAndFelt = useCallback(async (targetId: string, signal?: AbortSignal) => {
    setDetailLoading(true);
    setDetailError(null);

    try {
      const [detailRes, feltRes] = await Promise.all([
        fetchEarthquakeDetail(targetId, signal),
        fetchFeltReports(targetId, signal)
      ]);
      setDetail(detailRes);
      setFeltData(feltRes);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (targetId.startsWith('offline-')) {
        const fallback = eventsRef.current.find((e) => e.id === targetId);
        if (fallback) {
          setDetail({ event: fallback, parentEvent: null, aftershocks: [], feltReportsCount: 0 });
          setFeltData({ total: 0, averageIntensity: null, reports: [] });
          return;
        }
      }
      setDetailError(
        err instanceof Error ? err.message : 'Nu am putut încărca detaliile evenimentului.'
      );
    } finally {
      if (!signal?.aborted) {
        setDetailLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    setSubmitSuccess(null);
    setSubmitError(null);
    if (!selectedId) {
      setDetail(null);
      setFeltData(null);
      return;
    }
    const controller = new AbortController();
    void loadDetailAndFelt(selectedId, controller.signal);
    return () => controller.abort();
  }, [selectedId, loadDetailAndFelt]);

  async function handleSubmitFelt(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!detail) return;
    setSubmitting(true);
    setSubmitSuccess(null);
    setSubmitError(null);

    try {
      const res = await submitFeltReport(detail.event.id, {
        intensity,
        sector,
        notes: notes.trim() || undefined
      });
      setSubmitSuccess(
        res.updated
          ? `Raportul tău a fost actualizat (intensitate ${res.report.intensity}/10).`
          : `Raportul tău (intensitate ${res.report.intensity}/10) a fost înregistrat.`
      );
      await loadDetailAndFelt(detail.event.id);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Nu am putut trimite raportul „Am simțit”.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const activeEvent = detail?.event ?? null;

  useEffect(() => {
    if (activeEvent) {
      document.title = `Cutremur ${formatDecimalRo(activeEvent.magnitude, 1)} ${activeEvent.magnitudeType} (${activeEvent.region ?? 'România'}) — Seismo`;
    } else {
      document.title = 'Cutremure în România — Seismo';
    }
  }, [activeEvent]);

  const feltCount = useMemo(
    () => feltData?.total ?? detail?.feltReportsCount ?? 0,
    [feltData, detail]
  );

  const sequenceRoot = useMemo(() => {
    if (!detail) return null;
    return detail.parentEvent ?? detail.event;
  }, [detail]);

  const sequenceEvents = useMemo<EarthquakeItem[]>(() => {
    if (!detail) return [];
    const byId = new Map<string, EarthquakeItem>();
    if (detail.parentEvent) {
      byId.set(detail.parentEvent.id, detail.parentEvent);
    }
    byId.set(detail.event.id, detail.event);
    for (const aftershock of detail.aftershocks) {
      byId.set(aftershock.id, aftershock);
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
    );
  }, [detail]);

  return (
    <div className="page-shell">
      <Header
        activeRoute="earthquakes"
        onOpenAuth={() => setAuthModalMode(user ? 'prefs' : 'auth')}
      />

      <main className="eq-page-wrap">
        <div className="eq-page-head">
          <div className="eq-page-head-row">
            <div>
              <h1 className="eq-page-title">Cutremure în România</h1>
              <p className="eq-page-subtitle">
                Monitorizare INFP în timp real, distanța față de București și rapoarte „Am simțit”.
              </p>
            </div>
            {feedStatus && feedStatus.lastPollAt && feedStatus.lastStatus ? (
              <div className="eq-feed-status" data-testid="infp-feed-status">
                {feedStatus.lastStatus === 'ok' ? (
                  <span className="eq-status-pill ok">
                    <span className="eq-status-dot ok" aria-hidden="true" />
                    Flux INFP activ · ultima verificare {formatElapsedPhraseRo(feedStatus.lastPollAt)}
                  </span>
                ) : (
                  <span className="eq-status-pill danger">
                    <span className="eq-status-dot danger" aria-hidden="true" />
                    Flux INFP cu erori recente · ultima încercare{' '}
                    {formatElapsedPhraseRo(feedStatus.lastPollAt)}
                  </span>
                )}
                {feedStatus.activeDays > 0 ? (
                  <span className="eq-feed-meta">
                    {feedStatus.activeDays}{' '}
                    {feedStatus.activeDays === 1 ? 'zi activă' : 'zile active'} ·{' '}
                    {feedStatus.totalSuccessPolls.toLocaleString('ro-RO')} verificări reușite
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {listError ? (
          <div className="eq-notice danger" role="alert">
            {listError}
          </div>
        ) : null}

        <div className="eq-workspace">
          <section className="eq-panel eq-list-panel" aria-label="Listă evenimente seismice">
            <div className="eq-list-header">
              <h2 className="eq-panel-title">Evenimente recente (INFP)</h2>
              <div className="eq-filter-row" role="group" aria-label="Filtre cutremure">
                <button
                  type="button"
                  className="eq-chip"
                  aria-pressed={filterMode === 'all'}
                  onClick={() => setFilterMode('all')}
                >
                  Toate
                </button>
                <button
                  type="button"
                  className="eq-chip"
                  aria-pressed={filterMode === 'm4'}
                  onClick={() => setFilterMode('m4')}
                >
                  ≥ 4,0{'\u00A0'}ML
                </button>
                <button
                  type="button"
                  className="eq-chip"
                  aria-pressed={filterMode === 'felt'}
                  onClick={() => setFilterMode('felt')}
                >
                  Resimțite
                </button>
              </div>
            </div>

            {listLoading ? (
              <div className="eq-detail-stack" aria-live="polite" aria-busy="true">
                <span className="sr-only">Se încarcă evenimentele seismice...</span>
                <div className="eq-skeleton" />
                <div className="eq-skeleton" />
              </div>
            ) : events.length === 0 ? (
              <p className="eq-page-subtitle">
                Niciun cutremur nu corespunde filtrelor selectate.
              </p>
            ) : (
              <div className="eq-list">
                {events.map((ev) => {
                  const isCurrent = activeEvent?.id === ev.id || selectedId === ev.id;
                  const count = ev.aftershockCount ?? 0;
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      className="eq-card"
                      aria-current={isCurrent ? 'true' : 'false'}
                      onClick={() => selectEarthquake(ev.id, true)}
                    >
                      <div className="eq-card-top">
                        <span className={magnitudeBadgeClass(ev.magnitude)}>
                          {formatDecimalRo(ev.magnitude, 1)}{'\u00A0'}{ev.magnitudeType}
                        </span>
                        <span className="eq-card-badges">
                          {count > 0 ? (
                            <span className="eq-status-pill seq">
                              {count} {count === 1 ? 'replică' : 'replici'}
                            </span>
                          ) : ev.parentEventId ? (
                            <span className="eq-status-pill seq">Replică</span>
                          ) : null}
                          {ev.alertSentAt ? (
                            <span className="eq-status-pill ok">Alertă ≥ 4,0{'\u00A0'}ML</span>
                          ) : ev.feltInBucharest ? (
                            <span className="eq-status-pill warn">Resimțit</span>
                          ) : ev.magnitude >= 4.0 ? (
                            <span className="eq-status-pill warn">Alertă ≥ 4,0{'\u00A0'}ML</span>
                          ) : null}
                        </span>
                      </div>
                      <div className="eq-region">{ev.region ?? 'România'}</div>
                      <div className="eq-meta tabular">
                        <span>{formatDateRo(ev.occurredAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span>Adânc. {formatDecimalRo(ev.depthKm, 1)}{'\u00A0'}km</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDecimalRo(ev.distanceToBucharestKm, 1)}{'\u00A0'}km</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <div ref={detailColumnRef} className="eq-detail-stack">
            {detailLoading && !activeEvent ? (
              <div className="eq-panel" aria-live="polite" aria-busy="true">
                <span className="sr-only">Se încarcă detaliile evenimentului...</span>
                <div className="eq-skeleton" />
              </div>
            ) : detailError ? (
              <div className="eq-notice danger" role="alert">
                {detailError}
              </div>
            ) : activeEvent ? (
              <>
                <section className="eq-panel" aria-label="Detaliu eveniment seismic">
                  <div className="eq-detail-header">
                    <div>
                      <h2 className="eq-detail-title">
                        {formatDecimalRo(activeEvent.magnitude, 1)}{'\u00A0'}
                        {activeEvent.magnitudeType} · {activeEvent.region ?? 'România'}
                      </h2>
                      <p className="eq-page-subtitle tabular">
                        {formatDateRo(activeEvent.occurredAt)} ·{' '}
                        {formatDecimalRo(activeEvent.lat, 2)}°N, {formatDecimalRo(activeEvent.lng, 2)}°E
                      </p>
                      <p className="eq-ref-caption tabular" title={activeEvent.eventId}>
                        Ref. INFP: {formatShortInfpId(activeEvent.eventId)}
                      </p>
                    </div>
                    {activeEvent.alertSentAt || activeEvent.magnitude >= 4.0 ? (
                      <span className="eq-status-pill ok">
                        Prag alertă atins (≥ 4,0{'\u00A0'}ML)
                      </span>
                    ) : activeEvent.feltInBucharest ? (
                      <span className="eq-status-pill warn">Resimțit în București</span>
                    ) : (
                      <span className="eq-status-pill">
                        Sub pragul de alertă (4,0{'\u00A0'}ML)
                      </span>
                    )}
                  </div>

                  <div className="eq-metrics-grid tabular">
                    <div className="eq-metric-box">
                      <div className="eq-metric-label">Distanță București</div>
                      <div className="eq-metric-value">
                        {formatDecimalRo(activeEvent.distanceToBucharestKm, 1)}{'\u00A0'}km
                      </div>
                    </div>
                    <div className="eq-metric-box">
                      <div className="eq-metric-label">Adâncime focală</div>
                      <div className="eq-metric-value">
                        {formatDecimalRo(activeEvent.depthKm, 1)}{'\u00A0'}km
                      </div>
                    </div>
                    <div className="eq-metric-box">
                      <div className="eq-metric-label">Intensitate estimată</div>
                      <div className="eq-metric-value">
                        {activeEvent.estimatedIntensityBucharest !== null
                          ? `${formatDecimalRo(activeEvent.estimatedIntensityBucharest, 1)}\u00A0EMS`
                          : '—'}
                      </div>
                    </div>
                    <div className="eq-metric-box">
                      <div className="eq-metric-label">Rapoarte „Am simțit”</div>
                      <div className="eq-metric-value">
                        {feltCount}
                        {feltData?.averageIntensity ? ` (${feltData.averageIntensity}/10)` : ''}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="eq-panel" aria-label="Hartă epicentru și intensitate resimțită">
                  <h3 className="eq-panel-title">
                    Hartă epicentru și distanță față de București
                  </h3>
                  <EarthquakeEpicenterMap
                    activeEvent={activeEvent}
                    sequenceEvents={sequenceEvents}
                    feltReports={feltData?.reports ?? []}
                    onSelectEvent={(id) => selectEarthquake(id, false)}
                  />
                </section>

                <section className="eq-panel" aria-label="Secvența de replici">
                  <h3 className="eq-panel-title">
                    Secvența de replici (fereastră 6h / rază 50{'\u00A0'}km)
                  </h3>
                  {sequenceEvents.length > 1 && sequenceRoot ? (
                    <ul className="eq-aftershock-list tabular" data-testid="eq-sequence-timeline">
                      {sequenceEvents.map((seqEv) => {
                        const isRoot = seqEv.id === sequenceRoot.id;
                        const isSelected = seqEv.id === activeEvent.id;
                        const distFromRoot = isRoot
                          ? 0
                          : haversineKmClient(
                              sequenceRoot.lat,
                              sequenceRoot.lng,
                              seqEv.lat,
                              seqEv.lng
                            );
                        return (
                          <li key={seqEv.id}>
                            <button
                              type="button"
                              className="eq-aftershock-btn"
                              aria-current={isSelected ? 'true' : 'false'}
                              onClick={() => selectEarthquake(seqEv.id, false)}
                            >
                              <span className="eq-aftershock-main">
                                <span className={magnitudeBadgeClass(seqEv.magnitude)}>
                                  {seqEv.magnitude.toFixed(1).replace('.', ',')}{'\u00A0'}
                                  {seqEv.magnitudeType}
                                </span>
                                <span className="eq-aftershock-offset">
                                  {isRoot
                                    ? 'Șoc principal'
                                    : formatOffsetFromRoot(
                                        sequenceRoot.occurredAt,
                                        seqEv.occurredAt
                                      )}
                                </span>
                                <span className="eq-aftershock-meta">
                                  {isRoot
                                    ? seqEv.region ?? 'România'
                                    : `${formatDecimalRo(distFromRoot, 1)} km`}
                                  {' · '}adânc. {formatDecimalRo(seqEv.depthKm, 1)}{'\u00A0'}km
                                  {' · '}
                                  {formatDateRo(seqEv.occurredAt)}
                                </span>
                              </span>
                              {isRoot ? (
                                seqEv.alertSentAt ? (
                                  <span className="eq-status-pill ok">Alertă trimisă</span>
                                ) : (
                                  <span className="eq-status-pill">Eveniment inițial</span>
                                )
                              ) : seqEv.alertSentAt ? (
                                <span className="eq-status-pill danger">Escaladare alertă</span>
                              ) : seqEv.magnitude >= 4.0 || seqEv.feltInBucharest ? (
                                <span className="eq-status-pill warn">Alertă suprimată</span>
                              ) : (
                                <span className="eq-status-pill seq">În secvență</span>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="eq-page-subtitle">
                      Nicio replică înregistrată în fereastra de 6 ore (rază 50{'\u00A0'}km).
                    </p>
                  )}
                </section>

                <section className="eq-panel" aria-label="Formular Am simțit">
                  <h3 className="eq-panel-title">Am simțit acest cutremur</h3>
                  <p className="eq-page-subtitle">
                    Raportul tău ajută la cartografierea intensității resimțite în București.
                  </p>

                  {submitSuccess ? (
                    <div className="eq-notice ok" role="status">
                      {submitSuccess}
                    </div>
                  ) : null}
                  {submitError ? (
                    <div className="eq-notice danger" role="alert">
                      {submitError}
                    </div>
                  ) : null}

                  <form onSubmit={(e) => void handleSubmitFelt(e)}>
                    <div className="eq-intensity-grid" role="group" aria-label="Scală intensitate 1–10">
                      {INTENSITY_LABELS.map((item) => (
                        <button
                          key={item.value}
                          type="button"
                          className="eq-intensity-btn"
                          aria-pressed={intensity === item.value}
                          onClick={() => setIntensity(item.value)}
                        >
                          {item.value}
                          <small>{item.label}</small>
                        </button>
                      ))}
                    </div>

                    <div className="eq-form-row">
                      <div className="field">
                        <label htmlFor="felt-sector">Sector / zonă aproximativă</label>
                        <select
                          id="felt-sector"
                          value={sector}
                          onChange={(e) => setSector(e.target.value as SectorChoice)}
                        >
                          <option value="Sector 1">Sector 1</option>
                          <option value="Sector 2">Sector 2</option>
                          <option value="Sector 3">Sector 3</option>
                          <option value="Sector 4">Sector 4</option>
                          <option value="Sector 5">Sector 5</option>
                          <option value="Sector 6">Sector 6</option>
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="felt-notes">Observații scurte (opțional)</label>
                        <input
                          id="felt-notes"
                          type="text"
                          value={notes}
                          maxLength={240}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Ex: etaj 6, s-a mișcat lustra"
                        />
                      </div>
                    </div>

                    <button type="submit" className="btn btn-accent" disabled={submitting}>
                      {submitting ? 'Se trimite...' : 'Trimite raportul „Am simțit”'}
                    </button>
                  </form>
                </section>
              </>
            ) : (
              <div className="eq-panel">
                <p className="eq-page-subtitle">Selectează un eveniment seismic din listă.</p>
              </div>
            )}
          </div>
        </div>
      </main>

      {authModalMode === 'auth' ? (
        <AlertModal
          onClose={() => setAuthModalMode(null)}
          onSuccess={() => setAuthModalMode('prefs')}
          onOpenPreferences={() => setAuthModalMode('prefs')}
        />
      ) : null}
      {authModalMode === 'prefs' ? (
        <AlertPreferencesModal onClose={() => setAuthModalMode(null)} />
      ) : null}
    </div>
  );
}
