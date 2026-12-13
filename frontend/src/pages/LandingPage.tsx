import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Header } from '../components/Header';

export function LandingPage() {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    document.title = 'Seismo — Risc seismic București';
  }, []);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = query.trim();
    navigate(`/harta?q=${encodeURIComponent(trimmed)}`);
  };

  return (
    <div className="landing-shell">
      <Header activeRoute="landing" />

      <main className="landing-container">
        <section className="landing-section" aria-labelledby="hero-heading">
          <h1 id="hero-heading" className="hero-heading">
            Află dacă blocul tău e pe lista clădirilor cu risc seismic din București.
          </h1>
          <form className="search-form" onSubmit={handleSubmit}>
            <input
              id="landing-search"
              className="search-input"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Caută adresa"
              placeholder="Caută adresa, ex. Calea Victoriei 101"
            />
            <button type="submit" className="search-submit">
              Caută
            </button>
          </form>
          <p className="meta-line">
            Date de la Primăria Capitalei, actualizate la 12 decembrie 2026.
          </p>
          <Link to="/harta" className="map-direct-link">
            Sau deschide harta Bucureștiului →
          </Link>
        </section>

        <section className="landing-section" aria-labelledby="how-heading">
          <h2 id="how-heading" className="section-title">
            Cum funcționează
          </h2>
          <ol className="steps-list">
            <li className="landing-step-item">
              <span className="landing-step-num">1.</span>
              <p className="step-body">
                <strong className="step-title">Cauți adresa</strong> —{' '}
                <span className="step-desc">
                  Vezi dacă clădirea e pe lista oficială, ce clasă de risc are și dacă a fost
                  consolidată.
                </span>
              </p>
            </li>
            <li className="landing-step-item">
              <span className="landing-step-num">2.</span>
              <p className="step-body">
                <strong className="step-title">Citești ce înseamnă</strong> —{' '}
                <span className="step-desc">
                  RsI = risc ridicat, RsIV = risc scăzut. Clasa nu e un verdict asupra clădirii, ci
                  o încadrare preliminară.
                </span>
              </p>
            </li>
            <li className="landing-step-item">
              <span className="landing-step-num">3.</span>
              <p className="step-body">
                <strong className="step-title">Primești alerte (opțional)</strong> —{' '}
                <span className="step-desc">
                  Cont gratuit: email când are loc un cutremur{' '}
                  <span style={{ whiteSpace: 'nowrap' }}>≥&nbsp;5,0&nbsp;ML</span> în Vrancea sau
                  resimțit în București, pentru sectorul tău.
                </span>
              </p>
            </li>
          </ol>
        </section>

        <section className="landing-section" aria-label="Ghid de siguranță">
          <Link to="/ghid" className="guide-btn">
            Ghid de siguranță, disponibil și fără internet
          </Link>
          <p className="attribution">Sursa datelor: Primăria Municipiului București · DSU</p>
        </section>
      </main>
    </div>
  );
}
