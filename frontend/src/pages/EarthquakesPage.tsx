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
import { Header } from '../components/Header';
import { useAuth } from '../context/AuthContext';
import { formatElapsedPhraseRo } from '../utils/formatters';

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

const SECTOR_MAP_POSITIONS: Record<string, { x: number; y: number }> = {
  'Sector 1': { x: 195, y: 158 },
  'Sector 2': { x: 230, y: 168 },
  'Sector 3': { x: 235, y: 192 },
  'Sector 4': { x: 214, y: 206 },
  'Sector 5': { x: 185, y: 198 },
  'Sector 6': { x: 172, y: 176 }
};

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
      document.title = `Cutremur ${activeEvent.magnitude.toFixed(1).replace('.', ',')} ${activeEvent.magnitudeType} (${activeEvent.region ?? 'România'}) — Seismo`;
    } else {
      document.title = 'Cutremure Vrancea și România — Seismo';
    }
  }, [activeEvent]);

  const feltCount = useMemo(
    () => feltData?.total ?? detail?.feltReportsCount ?? 0,
    [feltData, detail]
  );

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
              <h1 className="eq-page-title">Cutremure Vrancea și România</h1>
              <p className="eq-page-subtitle">
                Monitorizare INFP în timp real, distanță față de București (44.4268, 26.1025) și
                rapoarte „Am simțit”.
              </p>
            </div>
            {feedStatus && feedStatus.lastPollAt && feedStatus.lastStatus ? (
              <div className="eq-feed-status" data-testid="infp-feed-status">
                {feedStatus.lastStatus === 'ok' ? (
                  <span className="eq-status-pill ok" role="status">
                    <span className="eq-status-dot ok" aria-hidden="true" />
                    Flux INFP activ · ultima verificare {formatElapsedPhraseRo(feedStatus.lastPollAt)}
                  </span>
                ) : (
                  <span className="eq-status-pill danger" role="status">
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
          <section className="eq-panel" aria-label="Listă evenimente seismice">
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
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      className="eq-card"
                      aria-current={isCurrent ? 'true' : 'false'}
                      onClick={() => {
                        setSelectedId(ev.id);
                        navigate(`/cutremure/${encodeURIComponent(ev.id)}`);
                      }}
                    >
                      <div className="eq-card-top">
                        <span className={magnitudeBadgeClass(ev.magnitude)}>
                          {ev.magnitude.toFixed(1).replace('.', ',')}{'\u00A0'}{ev.magnitudeType}
                        </span>
                        {ev.alertSentAt ? (
                          <span className="eq-status-pill ok">
                            Alertă trimisă
                            {ev.aftershockCount ? ` · ${ev.aftershockCount} replici` : ''}
                          </span>
                        ) : ev.feltInBucharest ? (
                          <span className="eq-status-pill warn">Resimțit în București</span>
                        ) : (
                          <span className="eq-status-pill">Sub prag</span>
                        )}
                      </div>
                      <div className="eq-region">{ev.region ?? 'România'}</div>
                      <div className="eq-meta tabular">
                        <span>{formatDateRo(ev.occurredAt)}</span>
                        <span>Adâncime {ev.depthKm.toFixed(0)}{'\u00A0'}km</span>
                        <span>{ev.distanceToBucharestKm.toFixed(1)}{'\u00A0'}km de București</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <div className="eq-detail-stack">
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
                        {activeEvent.magnitude.toFixed(1).replace('.', ',')}{'\u00A0'}
                        {activeEvent.magnitudeType} · {activeEvent.region ?? 'România'}
                      </h2>
                      <p className="eq-page-subtitle tabular">
                        {formatDateRo(activeEvent.occurredAt)} · ID INFP: {activeEvent.eventId}
                      </p>
                    </div>
                    {activeEvent.feltInBucharest ? (
                      <span className="eq-status-pill ok">Resimțit în București</span>
                    ) : (
                      <span className="eq-status-pill">Monitorizat INFP</span>
                    )}
                  </div>

                  <div className="eq-metrics-grid tabular">
                    <div className="eq-metric-box">
                      <div className="eq-metric-label">Distanță București</div>
                      <div className="eq-metric-value">
                        {activeEvent.distanceToBucharestKm.toFixed(1)}{'\u00A0'}km
                      </div>
                    </div>
                    <div className="eq-metric-box">
                      <div className="eq-metric-label">Adâncime focală</div>
                      <div className="eq-metric-value">
                        {activeEvent.depthKm.toFixed(1)}{'\u00A0'}km
                      </div>
                    </div>
                    <div className="eq-metric-box">
                      <div className="eq-metric-label">Intensitate estimată</div>
                      <div className="eq-metric-value">
                        {activeEvent.estimatedIntensityBucharest !== null
                          ? `${activeEvent.estimatedIntensityBucharest.toFixed(1).replace('.', ',')}\u00A0EMS`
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
                    Hartă epicentru și intensitate resimțită în București
                  </h3>
                  <div className="eq-map-box">
                    <svg
                      viewBox="0 0 720 260"
                      style={{ width: '100%', height: '100%', display: 'block' }}
                      role="img"
                      aria-label={`Hartă epicentru ${activeEvent.magnitude.toFixed(1)} ${activeEvent.magnitudeType} și rapoarte Am simțit`}
                    >
                      <rect width="720" height="260" fill="var(--color-map-land, #f2efe8)" />
                      <path
                        d="M0 190 Q240 165 440 195 T720 175 L720 260 L0 260 Z"
                        fill="var(--color-map-park, #e6eae0)"
                        opacity="0.65"
                      />
                      <path
                        d="M120 220 Q280 205 420 218 T610 195"
                        fill="none"
                        stroke="var(--color-map-water, #dce5ec)"
                        strokeWidth="10"
                        strokeLinecap="round"
                      />
                      <line
                        x1="210"
                        y1="182"
                        x2="575"
                        y2="68"
                        stroke="var(--color-border-default)"
                        strokeWidth="2"
                        strokeDasharray="6 5"
                      />
                      <circle cx="575" cy="68" r="28" fill="var(--rs2)" fillOpacity="0.16" />
                      <circle cx="575" cy="68" r="14" fill="var(--rs2)" fillOpacity="0.32" />
                      <circle
                        cx="575"
                        cy="68"
                        r="7"
                        fill="var(--rs2)"
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                      <text
                        x="475"
                        y="42"
                        fill="var(--color-text-primary)"
                        fontSize="12"
                        fontWeight="700"
                      >
                        Epicentru ({activeEvent.magnitude.toFixed(1).replace('.', ',')}{'\u00A0'}
                        {activeEvent.magnitudeType})
                      </text>
                      <rect
                        x="340"
                        y="112"
                        width="104"
                        height="22"
                        rx="11"
                        fill="var(--color-bg-surface)"
                        stroke="var(--color-border-default)"
                      />
                      <text
                        x="392"
                        y="127"
                        textAnchor="middle"
                        fill="var(--color-text-primary)"
                        fontSize="11"
                        fontWeight="600"
                      >
                        {activeEvent.distanceToBucharestKm.toFixed(1)}{'\u00A0'}km
                      </text>
                      <circle
                        cx="210"
                        cy="182"
                        r="38"
                        fill="var(--color-accent)"
                        fillOpacity="0.14"
                        stroke="var(--color-accent)"
                        strokeWidth="1.5"
                      />
                      {(feltData?.reports ?? []).slice(0, 12).map((rep) => {
                        const pos = (rep.sector && SECTOR_MAP_POSITIONS[rep.sector]) || {
                          x: 210,
                          y: 182
                        };
                        return (
                          <g key={rep.id}>
                            <circle
                              cx={pos.x}
                              cy={pos.y}
                              r={10}
                              fill={rep.intensity >= 6 ? 'var(--rs2)' : 'var(--color-btn-accent)'}
                            />
                            <text
                              x={pos.x}
                              y={pos.y + 4}
                              textAnchor="middle"
                              fill="var(--color-accent-on)"
                              fontSize="10"
                              fontWeight="700"
                            >
                              {rep.intensity}
                            </text>
                          </g>
                        );
                      })}
                      <text
                        x="210"
                        y="238"
                        textAnchor="middle"
                        fill="var(--color-text-primary)"
                        fontSize="12"
                        fontWeight="700"
                      >
                        București (44.4268, 26.1025)
                      </text>
                    </svg>
                  </div>
                </section>

                <section className="eq-panel" aria-label="Secvența de replici">
                  <h3 className="eq-panel-title">
                    Secvența de replici (fereastră 6h / rază 50{'\u00A0'}km)
                  </h3>
                  {detail?.parentEvent ? (
                    <p className="eq-page-subtitle">
                      Replică a evenimentului principal{' '}
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => {
                          setSelectedId(detail.parentEvent!.id);
                          navigate(`/cutremure/${encodeURIComponent(detail.parentEvent!.id)}`);
                        }}
                      >
                        {detail.parentEvent.magnitude.toFixed(1)}{'\u00A0'}
                        {detail.parentEvent.magnitudeType} ({formatDateRo(detail.parentEvent.occurredAt)})
                      </button>
                    </p>
                  ) : null}

                  {detail && detail.aftershocks.length > 0 ? (
                    <ul className="eq-aftershock-list tabular">
                      {detail.aftershocks.map((aftershock) => (
                        <li key={aftershock.id} className="eq-aftershock-item">
                          <span>
                            <strong>
                              {aftershock.magnitude.toFixed(1).replace('.', ',')}{'\u00A0'}
                              {aftershock.magnitudeType}
                            </strong>{' '}
                            · {formatDateRo(aftershock.occurredAt)} · Adâncime{' '}
                            {aftershock.depthKm.toFixed(0)}{'\u00A0'}km
                          </span>
                          {aftershock.alertSentAt ? (
                            <span className="eq-status-pill danger">Escaladare alertă</span>
                          ) : (
                            <span className="eq-status-pill warn">Alertă suprimată</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="eq-page-subtitle">
                      Nicio replică înregistrată în fereastra de 6 ore.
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
