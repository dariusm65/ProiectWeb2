import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export interface HeaderProps {
  activeRoute: 'landing' | 'map' | 'earthquakes' | 'guide' | 'curator';
  onOpenAuth?: () => void;
}

export function Header({ activeRoute, onOpenAuth }: HeaderProps) {
  const { user, theme, toggleTheme } = useAuth();
  const navigate = useNavigate();
  const themeLabel = theme === 'dark' ? 'Mod luminos' : 'Mod întunecat';

  const handlePreferencesClick = () => {
    if (onOpenAuth) {
      onOpenAuth();
    } else {
      navigate('/harta?auth=preferences');
    }
  };

  return (
    <header className="topbar">
      <Link to="/" className="brand-link">
        <svg viewBox="0 0 44 44" width={36} height={36} fill="none" aria-hidden="true">
          <rect width="44" height="44" rx="10" fill="var(--color-accent)" />
          <circle cx="22" cy="23.5" r="2.4" fill="var(--color-accent-on)" />
          <path
            d="M17.5 26.5A5.4 5.4 0 1 1 26.5 26.5"
            stroke="var(--color-accent-on)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M13.8 28.5A9.6 9.6 0 1 1 30.2 28.5"
            stroke="var(--color-accent-on)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeOpacity="0.88"
          />
          <path
            d="M8.7 26.2A13.6 13.6 0 0 1 22 9.9"
            stroke="var(--color-accent-on)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeOpacity="0.7"
          />
          <path
            d="M25.8 10.5A13.6 13.6 0 0 1 35.3 26.2"
            stroke="var(--color-accent-on)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeOpacity="0.7"
          />
          <path
            d="M11.2 10.4A17.0 17.0 0 0 1 32.8 10.4"
            stroke="var(--color-accent-on)"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeOpacity="0.48"
          />
        </svg>
        <span className="brand-title">Seismo</span>
      </Link>

      <div className="nav-row">
        <nav className="nav-links" aria-label="Navigație principală">
          <Link
            to="/harta"
            className={activeRoute === 'map' ? 'nav-link active' : 'nav-link'}
            aria-current={activeRoute === 'map' ? 'page' : undefined}
          >
            Hartă
          </Link>
          <Link
            to="/cutremure"
            className={activeRoute === 'earthquakes' ? 'nav-link active' : 'nav-link'}
            aria-current={activeRoute === 'earthquakes' ? 'page' : undefined}
          >
            Cutremure
          </Link>
          <Link
            to="/ghid"
            className={activeRoute === 'guide' ? 'nav-link active' : 'nav-link'}
            aria-current={activeRoute === 'guide' ? 'page' : undefined}
          >
            Ghid
          </Link>
          {user && (user.role === 'curator' || user.role === 'admin') ? (
            <Link
              to="/curatori"
              className={activeRoute === 'curator' ? 'nav-link active' : 'nav-link'}
              aria-current={activeRoute === 'curator' ? 'page' : undefined}
            >
              Curatori
            </Link>
          ) : null}
        </nav>

        <div className="nav-actions">
          <button
            type="button"
            id="theme-toggle"
            className="btn"
            onClick={toggleTheme}
            aria-label={themeLabel}
          >
            {themeLabel}
          </button>

          {user ? (
            <button type="button" className="btn btn-accent" onClick={handlePreferencesClick}>
              Preferințe
            </button>
          ) : onOpenAuth ? (
            <button type="button" className="btn btn-accent" onClick={onOpenAuth}>
              Intră în cont
            </button>
          ) : (
            <Link to="/harta?auth=login" className="btn btn-accent">
              Intră în cont
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
