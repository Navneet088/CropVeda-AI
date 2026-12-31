import { useState } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { useI18n } from './i18n/index.jsx';
import { AppShell, FullPageLoader } from './components/AppShell.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { OverviewPage } from './pages/OverviewPage.jsx';
import { SoilPage } from './pages/SoilPage.jsx';
import { CropPage } from './pages/CropPage.jsx';
import { FertilizerPage } from './pages/FertilizerPage.jsx';
import { PlantDiseasePage } from './pages/PlantDiseasePage.jsx';
import { WeatherPage } from './pages/WeatherPage.jsx';
import { MandiPage } from './pages/MandiPage.jsx';
import { HistoryPage } from './pages/HistoryPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';
import { PrivacyPage } from './pages/PrivacyPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';

function BootError() {
  const { refreshSession } = useAuth();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function retry() {
    setBusy(true);
    setFailed(false);
    try {
      await refreshSession();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="boot-screen">
      <div className="card boot-card">
        <span className="eyebrow eyebrow--accent">{t('Connection problem')}</span>
        <h1>{t('We could not open CropVeda AI')}</h1>
        <p className="muted">
          {t('The server did not answer. Check your connection, then try again. If you run CropVeda AI yourself, make sure the Node server is running.')}
        </p>
        {failed ? (
          <div className="alert alert--error" role="alert">
            {t('Still no answer from the server. Give it a moment and try once more.')}
          </div>
        ) : null}
        <button type="button" className="btn btn--lg" onClick={retry} disabled={busy}>
          {busy ? (
            <>
              <span className="spinner" aria-hidden="true" />
              {t('Trying again…')}
            </>
          ) : (
            t('Try again')
          )}
        </button>
      </div>
    </div>
  );
}

function RequireAuth() {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <Outlet />;
}

function AppRoutes() {
  const { t } = useI18n();
  const { status, user } = useAuth();
  const isPublicEntry = window.location.pathname === '/'
    || window.location.pathname === '/login'
    || window.location.pathname === '/signup'
    || window.location.pathname === '/privacy';
  if (status === 'loading' && !isPublicEntry) {
    return (
      <FullPageLoader
        label={t('Opening CropVeda AI…')}
        detail={t('Gathering your tools, saved field notes and account.')}
        full
      />
    );
  }
  if (status === 'error' && window.location.pathname !== '/' && window.location.pathname !== '/privacy') {
    return <BootError />;
  }

  return (
    <Routes>
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route
        path="/login"
        element={status === 'loading' ? (
          <FullPageLoader
            label={t('Checking your session…')}
            detail={t('Confirming your account so we can open the right screen.')}
            full
          />
        ) : <LoginPage />}
      />
      <Route
        path="/signup"
        element={status === 'loading' ? (
          <FullPageLoader
            label={t('Checking your session…')}
            detail={t('Confirming your account so we can open the right screen.')}
            full
          />
        ) : <LoginPage initialMode="register" />}
      />
      <Route path="/" element={status === 'loading' ? <LandingPage /> : user ? <AppShell /> : <LandingPage />}>
        <Route index element={<OverviewPage />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route path="weather" element={<WeatherPage />} />
          <Route path="mandi" element={<MandiPage />} />
          <Route path="soil" element={<SoilPage />} />
          <Route path="crop" element={<CropPage />} />
          <Route path="fertilizer" element={<FertilizerPage />} />
          <Route path="plant-disease" element={<PlantDiseasePage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
