import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { AuthPage } from './pages/AuthPage';
import { CuratorReviewPage } from './pages/CuratorReviewPage';
import { EarthquakesPage } from './pages/EarthquakesPage';
import { LandingPage } from './pages/LandingPage';
import { MapExplorerPage } from './pages/MapExplorerPage';
import { ProtectedPage } from './pages/ProtectedPage';
import { StatsSafetyPage } from './pages/StatsSafetyPage';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/harta" element={<MapExplorerPage />} />
          <Route path="/cutremure" element={<EarthquakesPage />} />
          <Route path="/cutremure/:id" element={<EarthquakesPage />} />
          <Route path="/ghid" element={<StatsSafetyPage />} />
          <Route path="/curatori" element={<CuratorReviewPage />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route path="/protected" element={<ProtectedPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
