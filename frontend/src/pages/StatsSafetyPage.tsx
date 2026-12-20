import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, fetchBuildingStats, type BuildingStatsResponse } from '../api/client';
import { Header } from '../components/Header';
import { LEGEND_CATEGORY_KEYS, RISK_CATEGORY_CONFIG } from '../constants/riskCategories';

type LoadState = 'loading' | 'ready' | 'error';

function formatPercent(part: number, total: number): string {
  if (total <= 0) return '0%';
  const pct = (part / total) * 100;
  return `${pct >= 10 || pct === 0 ? pct.toFixed(0) : pct.toFixed(1)}%`;
}

function formatUpdatedDate(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('ro-RO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

export function StatsSafetyPage() {
  const [status, setStatus] = useState<LoadState>('loading');
  const [stats, setStats] = useState<BuildingStatsResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isOfflineError, setIsOfflineError] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    document.title = 'Ghid de siguranță și statistici — Seismo';
    const controller = new AbortController();
    setStatus('loading');
    setErrorMessage(null);
    setIsOfflineError(false);

    void fetchBuildingStats(controller.signal)
      .then((nextStats) => {
        if (!controller.signal.aborted) {
          setStats(nextStats);
          setStatus('ready');
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        setIsOfflineError(offline);
        if (offline) {
          setErrorMessage(
            'Statisticile live nu sunt disponibile fără conexiune la internet. Ghidul de siguranță de mai sus rămâne accesibil offline.'
          );
        } else if (err instanceof ApiError) {
          setErrorMessage(err.message);
        } else {
          setErrorMessage(
            'Nu am putut încărca statisticile live din server. Verifică conexiunea și încearcă din nou.'
          );
        }
        setStatus('error');
      });

    return () => {
      controller.abort();
    };
  }, [reloadCount]);

  const totalBuildings = stats?.totalBuildings ?? 0;
  const rs1Count = stats?.byRiskCategory.RsI ?? 0;
  const consolidatedCount = stats?.byConsolidationStatus.consolidated ?? 0;
  const sectorRows = stats?.sectorBreakdown ?? [];

  const riskRows = LEGEND_CATEGORY_KEYS.map((key) => {
    const cfg = RISK_CATEGORY_CONFIG[key];
    return {
      key,
      label: cfg.statsLabel,
      color: cfg.color,
      count: stats?.byRiskCategory[key] ?? 0
    };
  });

  const maxRiskCount = Math.max(...riskRows.map((row) => row.count), 1);

  const sectorTotals = sectorRows.reduce(
    (acc, row) => ({
      highRisk: acc.highRisk + row.highRisk,
      urgency: acc.urgency + row.byRiskCategory.urgency,
      consolidated: acc.consolidated + row.consolidated,
      total: acc.total + row.total
    }),
    { highRisk: 0, urgency: 0, consolidated: 0, total: 0 }
  );

  const maxConsolidationYearCount = Math.max(
    ...(stats?.consolidationByYear.map((row) => row.count) ?? [0]),
    1
  );

  const updatedLabel = formatUpdatedDate(stats?.lastUpdatedAt ?? null);

  return (
    <>
      <Header activeRoute="guide" />

      <main className="editorial">
        <section className="guide-zone" aria-label="Ghid de siguranță la cutremur">
          <div className="guide-head">
            <h1 className="guide-title">Ghid de siguranță la cutremur</h1>
            <div className="guide-actions print-hide">
              <span className="offline-badge" role="status">
                Disponibil și fără internet
              </span>
              <button type="button" className="btn" onClick={() => window.print()}>
                Printează ghidul
              </button>
            </div>
          </div>

          <div className="phase-block">
            <h2 className="phase-title">ÎN TIMPUL CUTREMURULUI</h2>
            <ol className="step-list">
              <li className="step-item">
                <span className="step-num">1.</span>
                <span className="step-text">Rămâi pe loc. Adăpostește-te sub o masă solidă.</span>
              </li>
              <li className="step-item">
                <span className="step-num">2.</span>
                <span className="step-text">Protejează-ți capul și gâtul.</span>
              </li>
              <li className="step-item">
                <span className="step-num">3.</span>
                <span className="step-text">Nu folosi liftul și nu ieși pe scări.</span>
              </li>
              <li className="step-item">
                <span className="step-num">4.</span>
                <span className="step-text">Stai departe de ferestre și de balcon.</span>
              </li>
            </ol>
          </div>

          <div className="phase-block">
            <h2 className="phase-title">DUPĂ CUTREMUR</h2>
            <ol className="step-list">
              <li className="step-item">
                <span className="step-num">1.</span>
                <span className="step-text">
                  Dacă miroase a gaz, nu aprinde flacără și nu folosi întrerupătoare electrice.
                </span>
              </li>
              <li className="step-item">
                <span className="step-num">2.</span>
                <span className="step-text">
                  Închide robinetul principal de gaz și deschide ferestrele, dacă e sigur.
                </span>
              </li>
              <li className="step-item">
                <span className="step-num">3.</span>
                <span className="step-text">
                  Ieși din clădire doar pe scări, fără lift, și sună la 112 de afară.
                </span>
              </li>
              <li className="step-item">
                <span className="step-num">4.</span>
                <span className="step-text">
                  Trimite SMS, nu apela, ca să nu blochezi rețeaua.
                </span>
              </li>
              <li className="step-item">
                <span className="step-num">5.</span>
                <span className="step-text">
                  Urmărește anunțurile oficiale (RO-ALERT, DSU / IGSU).
                </span>
              </li>
            </ol>
          </div>

          <div className="phase-block">
            <h2 className="phase-title">ÎNAINTE DE CUTREMUR</h2>
            <ol className="step-list">
              <li className="step-item">
                <span className="step-num">1.</span>
                <span className="step-text">
                  Pregătește rucsacul de urgență al familiei (apă, lanternă, copii ale actelor).
                </span>
              </li>
              <li className="step-item">
                <span className="step-num">2.</span>
                <span className="step-text">Fixează mobila grea și bibliotecile de perete.</span>
              </li>
              <li className="step-item">
                <span className="step-num">3.</span>
                <span className="step-text">
                  Alege locuri sigure în fiecare cameră, departe de ferestre.
                </span>
              </li>
              <li className="step-item">
                <span className="step-num">4.</span>
                <span className="step-text">Memorează unde se opresc gazele, apa și curentul.</span>
              </li>
            </ol>
          </div>

          <p className="guide-source">
            Sursa recomandărilor: DSU / IGSU · fiipregatit.ro · Conținut ghid actualizat la 13
            decembrie 2026
          </p>
        </section>

        {status === 'loading' ? (
          <section
            className="stats-state-zone"
            aria-label="Statistici clădiri expertizate"
            aria-busy="true"
            role="status"
          >
            <div className="stats-skeleton-hero" aria-hidden="true" />
            <div className="stats-skeleton-grid" aria-hidden="true">
              <div className="stats-skeleton-card" />
              <div className="stats-skeleton-card" />
              <div className="stats-skeleton-card" />
            </div>
            <p className="card-meta">Se încarcă statisticile live din registrul AMCCRS…</p>
          </section>
        ) : null}

        {status === 'error' ? (
          <section className="stats-state-zone" aria-label="Statistici clădiri expertizate">
            <h2 className="section-heading">Statistici clădiri expertizate</h2>
            <div className={`state-box ${isOfflineError ? '' : 'error'}`} role="alert">
              <p className="stats-state-msg">{errorMessage}</p>
              <button
                type="button"
                className="btn"
                onClick={() => setReloadCount((count) => count + 1)}
              >
                Reîncearcă
              </button>
            </div>
          </section>
        ) : null}

        {status === 'ready' && stats && totalBuildings === 0 ? (
          <section className="stats-state-zone" aria-label="Statistici clădiri expertizate">
            <h2 className="section-heading">Statistici clădiri expertizate</h2>
            <div className="state-box" role="status">
              <p className="stats-state-msg">
                Nu există încă imobile expertizate în baza de date. Statisticile vor apărea automat
                după importul registrului AMCCRS.
              </p>
              <Link to="/harta" className="btn">
                Deschide harta Bucureștiului
              </Link>
            </div>
          </section>
        ) : null}

        {status === 'ready' && stats && totalBuildings > 0 ? (
          <>
            <section className="hero-zone" aria-label="Sumar clădiri expertizate">
              <p className="hero-line">
                <span className="hero-number" data-testid="stats-total-buildings">
                  {totalBuildings.toLocaleString('ro-RO')}
                </span>
                <span className="hero-unit">de clădiri</span>
              </p>
              <p className="hero-subline">sunt în registrul oficial al Primăriei Capitalei.</p>
              <p className="hero-detail">
                Dintre ele, <strong>{rs1Count.toLocaleString('ro-RO')}</strong> sunt în clasa{' '}
                <strong>RsI</strong> (risc seismic maxim), iar{' '}
                <strong>{consolidatedCount.toLocaleString('ro-RO')}</strong> sunt{' '}
                <strong>consolidate</strong>.
              </p>

              <div className="stats-kpi-grid" aria-label="Indicatori de acoperire și revizuire">
                <div className="stats-kpi-card">
                  <span className="stats-kpi-label">Pe hartă (geocodate)</span>
                  <strong className="stats-kpi-value" data-testid="stats-visible-on-map">
                    {stats.geocoding.visibleOnMap.toLocaleString('ro-RO')}
                  </strong>
                  <span className="stats-kpi-sub">
                    {stats.geocoding.coveragePercent.toLocaleString('ro-RO')}% din total ·{' '}
                    {stats.geocodedCount.toLocaleString('ro-RO')} cu coordonate
                  </span>
                </div>

                <div className="stats-kpi-card">
                  <span className="stats-kpi-label">Consolidate</span>
                  <strong className="stats-kpi-value" data-testid="stats-consolidated-count">
                    {consolidatedCount.toLocaleString('ro-RO')}
                  </strong>
                  <span className="stats-kpi-sub">
                    {formatPercent(consolidatedCount, totalBuildings)} din imobilele expertizate
                  </span>
                </div>

                <div className="stats-kpi-card">
                  <span className="stats-kpi-label">În revizuire manuală</span>
                  <strong className="stats-kpi-value" data-testid="stats-pending-review">
                    {stats.pendingManualReview.toLocaleString('ro-RO')}
                  </strong>
                  <span className="stats-kpi-sub">
                    {stats.geocoding.geocodePendingReview.toLocaleString('ro-RO')} geocodare ·{' '}
                    {stats.geocoding.duplicateCandidates.toLocaleString('ro-RO')} duplicate
                  </span>
                </div>
              </div>

              <p className="hero-meta">
                Date agregate live din PostgreSQL · Sursa: AMCCRS / Primăria Municipiului București
                {updatedLabel ? ` · Ultima actualizare în bază: ${updatedLabel}` : ''}
              </p>
            </section>

            <section className="data-zone" aria-label="Situația pe sectoare și clase de risc">
              <div>
                <h2 className="section-heading">Situația pe sectoare</h2>
                <div className="table-scroll">
                  <table className="sector-table" data-testid="stats-sector-table">
                    <thead>
                      <tr>
                        <th>Sector</th>
                        <th className="num">RsI + RsII</th>
                        <th className="num">U1–U3</th>
                        <th className="num">Consolidate</th>
                        <th className="num">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sectorRows.map((row) => (
                        <tr key={row.sector}>
                          <td>{row.sector}</td>
                          <td className="num">{row.highRisk.toLocaleString('ro-RO')}</td>
                          <td className="num">
                            {row.byRiskCategory.urgency.toLocaleString('ro-RO')}
                          </td>
                          <td className="num">{row.consolidated.toLocaleString('ro-RO')}</td>
                          <td className="num">{row.total.toLocaleString('ro-RO')}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <th scope="row">Total București</th>
                        <td className="num">{sectorTotals.highRisk.toLocaleString('ro-RO')}</td>
                        <td className="num">{sectorTotals.urgency.toLocaleString('ro-RO')}</td>
                        <td className="num">
                          {sectorTotals.consolidated.toLocaleString('ro-RO')}
                        </td>
                        <td className="num">{sectorTotals.total.toLocaleString('ro-RO')}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div>
                <h2 className="section-heading">Împărțire după clasa de risc</h2>
                <div className="risk-rows" data-testid="stats-risk-breakdown">
                  {riskRows.map((row) => {
                    const widthPercent =
                      row.count > 0
                        ? Math.max(3, Math.round((row.count / maxRiskCount) * 100))
                        : 0;
                    return (
                      <div key={row.key} className="risk-row" data-risk-category={row.key}>
                        <span className="risk-label">
                          <span
                            className="dot"
                            aria-hidden="true"
                            style={{ backgroundColor: row.color }}
                          />
                          <span>{row.label}</span>
                        </span>
                        <div className="risk-track">
                          <div
                            className="risk-fill"
                            style={{
                              width: `${widthPercent}%`,
                              backgroundColor: row.color
                            }}
                          />
                        </div>
                        <span className="num">
                          {row.count.toLocaleString('ro-RO')}{' '}
                          <span className="risk-pct">
                            ({formatPercent(row.count, totalBuildings)})
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="card-meta" style={{ marginTop: 'var(--space-3)' }}>
                  <strong>Clasele RsI–RsIV</strong> indică vulnerabilitatea seismică conform
                  normativului actual (RsI = risc maxim de prăbușire la cutremur major).{' '}
                  <strong>Categoriile U1–U3</strong> provin din normativul vechi P100-92 (anterior
                  claselor RsI–RsIV): <strong>U1</strong> = urgență maximă (intervenție recomandată
                  în max. 2 ani), <strong>U2</strong> = urgență medie (max. 5 ani),{' '}
                  <strong>U3</strong> = urgență redusă (max. 10 ani).
                </p>
              </div>

              <div className="consolidation-zone">
                <h2 className="section-heading">Evoluția consolidărilor pe ani</h2>
                {stats.hasConsolidationYears && stats.consolidationByYear.length > 0 ? (
                  <div className="risk-rows" data-testid="stats-consolidation-years">
                    {stats.consolidationByYear.map((row) => {
                      const widthPercent =
                        row.count > 0
                          ? Math.max(4, Math.round((row.count / maxConsolidationYearCount) * 100))
                          : 0;
                      return (
                        <div key={row.year} className="risk-row">
                          <span>{row.year}</span>
                          <div className="risk-track">
                            <div
                              className="risk-fill"
                              style={{
                                width: `${widthPercent}%`,
                                backgroundColor: RISK_CATEGORY_CONFIG.consolidated.color
                              }}
                            />
                          </div>
                          <span className="num">{row.count.toLocaleString('ro-RO')}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="stats-note-card" data-testid="stats-consolidation-note">
                    <p className="stats-note-lead">
                      <strong>{consolidatedCount.toLocaleString('ro-RO')}</strong> clădiri figurează
                      ca <strong>consolidate</strong> în registrul actual.
                    </p>
                    <p className="card-meta">{stats.consolidationYearNote}</p>
                  </div>
                )}
              </div>
            </section>
          </>
        ) : null}
      </main>

      <div className="skyline-bg" aria-hidden="true">
        <svg viewBox="0 0 1440 160" preserveAspectRatio="xMidYMax slice">
          <path
            className="skyline-lens"
            d="M0 74 H88 V56 H142 V36 H198 V56 H234 V82 H352 V46 H468 V92 L508 76 L548 92 V60 H598 V40 H660 V60 H694 V86 H826 V50 H950 V62 H1018 V44 H1074 V82 H1200 V44 H1270 V60 H1338 V76 H1440 V160 H0 Z"
          />
          <path
            className="skyline-contour"
            d="M0 74 H88 V56 H142 V36 H198 V56 H234 V82 H352 V46 H468 V92 L508 76 L548 92 V60 H598 V40 H660 V60 H694 V86 H826 V50 H950 V62 H1018 V44 H1074 V82 H1200 V44 H1270 V60 H1338 V76 H1440"
          />
        </svg>
      </div>
    </>
  );
}
