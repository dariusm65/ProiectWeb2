import { useEffect, useState } from 'react';
import { fetchStatsSummary, OFFLINE_STATS, type StatsSummary } from '../api/client';
import { Header } from '../components/Header';

interface SectorRow {
  label: string;
  highRisk: number;
  consolidated: number;
  total: number;
}

interface RiskRow {
  label: string;
  count: number;
}

export function StatsSafetyPage() {
  const [summary, setSummary] = useState<StatsSummary>(OFFLINE_STATS);

  useEffect(() => {
    document.title = 'Ghid de siguranță și statistici — Seismo';
    const controller = new AbortController();
    void fetchStatsSummary(controller.signal)
      .then(({ summary: nextSummary }) => {
        if (!controller.signal.aborted) {
          setSummary(nextSummary);
        }
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
    };
  }, []);

  const rs1Count = summary.byRiskCategory.RsI ?? 415;

  const sectorRows: SectorRow[] = [
    {
      label: 'Sector 1',
      highRisk: 312,
      consolidated: 44,
      total: summary.bySector['Sector 1'] ?? 845
    },
    {
      label: 'Sector 2',
      highRisk: 184,
      consolidated: 22,
      total: summary.bySector['Sector 2'] ?? 612
    },
    {
      label: 'Sector 3',
      highRisk: 246,
      consolidated: 31,
      total: summary.bySector['Sector 3'] ?? 728
    },
    {
      label: 'Sector 4',
      highRisk: 78,
      consolidated: 11,
      total: summary.bySector['Sector 4'] ?? 294
    },
    {
      label: 'Sect. 5–6',
      highRisk: 78,
      consolidated: 10,
      total:
        (summary.bySector['Sector 5'] ?? 195) + (summary.bySector['Sector 6'] ?? 125)
    }
  ];

  const riskRows: RiskRow[] = [
    { label: 'RsI (cea mai ridicată)', count: summary.byRiskCategory.RsI ?? 415 },
    { label: 'RsII', count: summary.byRiskCategory.RsII ?? 483 },
    { label: 'RsIII', count: summary.byRiskCategory.RsIII ?? 298 },
    { label: 'RsIV', count: summary.byRiskCategory.RsIV ?? 89 },
    { label: 'Urgență U1–U3', count: summary.byRiskCategory.urgency ?? 1124 },
    { label: 'Consolidate', count: summary.byRiskCategory.consolidated ?? 118 },
    { label: 'Neîncadrate', count: summary.byRiskCategory.uncategorized ?? 272 }
  ];

  const maxRiskCount = Math.max(...riskRows.map((row) => row.count), 1);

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

        <section className="hero-zone" aria-label="Sumar clădiri expertizate">
          <p className="hero-line">
            <span className="hero-number">{summary.totalBuildings.toLocaleString('ro-RO')}</span>
            <span className="hero-unit">de clădiri</span>
          </p>
          <p className="hero-subline">sunt pe lista Primăriei Capitalei.</p>
          <p className="hero-detail">
            Dintre ele, <strong>{rs1Count.toLocaleString('ro-RO')}</strong> sunt în clasa{' '}
            <strong>RsI</strong>, cea mai ridicată.
          </p>
          <p className="hero-meta">
            Listă actualizată la 12 decembrie 2026 · Sursa: Primăria Municipiului București
          </p>
        </section>

        <section className="data-zone" aria-label="Situația pe sectoare și clase de risc">
          <div>
            <h2 className="section-heading">Situația pe sectoare</h2>
            <table className="sector-table">
              <thead>
                <tr>
                  <th>Sector</th>
                  <th className="num">RsI + RsII</th>
                  <th className="num">Consolidate</th>
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {sectorRows.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td className="num">{row.highRisk.toLocaleString('ro-RO')}</td>
                    <td className="num">{row.consolidated.toLocaleString('ro-RO')}</td>
                    <td className="num">{row.total.toLocaleString('ro-RO')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <h2 className="section-heading">Împărțire după clasa de risc</h2>
            <div className="risk-rows">
              {riskRows.map((row) => {
                const widthPercent = Math.max(4, Math.round((row.count / maxRiskCount) * 82));
                return (
                  <div key={row.label} className="risk-row">
                    <span>{row.label}</span>
                    <div className="risk-track">
                      <div className="risk-fill" style={{ width: `${widthPercent}%` }} />
                    </div>
                    <span className="num">{row.count.toLocaleString('ro-RO')}</span>
                  </div>
                );
              })}
            </div>
            <p className="card-meta" style={{ marginTop: 'var(--space-3)' }}>
              <strong>Clasele RsI–RsIV</strong> indică vulnerabilitatea seismică conform normativului
              actual (RsI = risc maxim de prăbușire la cutremur major).{' '}
              <strong>Categoriile U1–U3</strong> provin din normativul vechi P100-92 (anterior
              claselor RsI–RsIV): <strong>U1</strong> = urgență maximă (intervenție recomandată în
              max. 2 ani), <strong>U2</strong> = urgență medie (max. 5 ani),{' '}
              <strong>U3</strong> = urgență redusă (max. 10 ani).
            </p>
          </div>
        </section>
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
