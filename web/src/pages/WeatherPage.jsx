import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  CircleAlert,
  CloudOff,
  CloudRain,
  History,
  Leaf,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../lib/api.js';
import { relativeUpdated } from '../lib/weather.js';
import { intlLocale } from '../i18n/locale.js';
import { useI18n } from '../i18n/index.jsx';
import { LocationPickerModal, LocationSearch } from '../components/WeatherLocationPicker.jsx';
import { WeatherDashboard } from '../components/WeatherDashboard.jsx';
import { ErrorCard } from '../components/PageStates.jsx';

const SETUP_POINTS = [
  {
    icon: CloudRain,
    title: 'Rain timing, not just a percentage',
    text: 'See when rain may start, how much is expected and which hours stay dry for spraying or field work.',
  },
  {
    icon: Leaf,
    title: 'Advisories for your field',
    text: 'Spray windows, irrigation holds, heat and cold stress, fungal risk, wind and harvest conditions at a glance.',
  },
  {
    icon: History,
    title: 'History that stays with you',
    text: 'Past 24-hour readings plus a daily log saved for each day you check the forecast, kept for 14 days per place.',
  },
];

export function WeatherPage() {
  const { config, refreshSession } = useAuth();
  const { t, localize } = useI18n();
  const weatherEnabled = Boolean(config?.weatherEnabled);
  const [state, setState] = useState({ phase: 'loading', data: null, error: null });
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(false);
  const [setupError, setSetupError] = useState('');
  const [setupStillOff, setSetupStillOff] = useState(false);
  const [loadingPlace, setLoadingPlace] = useState('');

  const controllerRef = useRef(null);
  const seqRef = useRef(0);
  const hasDataRef = useRef(false);

  const load = useCallback(async ({ fresh = false } = {}) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const seq = seqRef.current + 1;
    seqRef.current = seq;
    setRefreshError('');
    if (fresh) setRefreshing(true);
    try {
      const data = await apiRequest(`/weather${fresh ? '?fresh=1' : ''}`, { signal: controller.signal });
      if (seqRef.current !== seq) return;
      hasDataRef.current = Boolean(data?.configured && data?.location && data?.weather);
      setState({ phase: 'ready', data, error: null });
      setLoadingPlace('');
    } catch (error) {
      if (controller.signal.aborted || error?.name === 'AbortError' || seqRef.current !== seq) return;
      if (hasDataRef.current) {
        setRefreshError(error.message || 'Weather could not be refreshed right now. Showing the last reading.');
      } else {
        setState({ phase: 'error', data: null, error });
        setLoadingPlace('');
      }
    } finally {
      if (seqRef.current === seq) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!weatherEnabled) {
      controllerRef.current?.abort();
      return undefined;
    }
    hasDataRef.current = false;
    setState({ phase: 'loading', data: null, error: null });
    load();
    return () => controllerRef.current?.abort();
  }, [weatherEnabled, load]);

  const today = new Intl.DateTimeFormat(intlLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  async function handleCheckSetup() {
    if (checkingSetup) return;
    setCheckingSetup(true);
    setSetupError('');
    setSetupStillOff(false);
    try {
      const session = await refreshSession();
      if (!session?.config?.weatherEnabled) setSetupStillOff(true);
    } catch (error) {
      setSetupError(error.message || 'Could not reach the server. Check your connection and try again.');
    } finally {
      setCheckingSetup(false);
    }
  }

  function handleLocationSaved(location) {
    setPickerOpen(false);
    setRefreshError('');
    hasDataRef.current = false;
    setLoadingPlace(location?.name || '');
    setState({ phase: 'loading', data: null, error: null });
    load();
  }

  const data = state.data;
  const configured = weatherEnabled && data?.configured !== false;
  const hasLocation = configured && Boolean(data?.location);
  const weather = hasLocation ? data?.weather : null;
  const placeName = data?.location?.name || '';
  const isUnconfigured =
    !weatherEnabled || (state.phase === 'ready' && data?.configured === false);

  return (
    <div className="page wx-page">
      <header className="page-head">
        <div className="page-head__text">
          <span className="eyebrow">{t('Field weather · {date}', { date: today })}</span>
          <h1 className="page-title">{t('Weather & field advisories')}</h1>
          <p className="lede">
            {t('Conditions right now, the next 24 hours and 10 days, what the weather means for spraying, irrigation and harvest, and the history recorded at your farm location.')}
          </p>
        </div>
        {hasLocation && weather ? (
          <div className="page-head__actions wx-head-actions">
            <button
              type="button"
              className="wx-loc-chip"
              onClick={() => setPickerOpen(true)}
              title={t('Change farm weather location')}
            >
              <MapPin size={16} aria-hidden="true" />
              <span className="wx-loc-chip__text">
                <span className="wx-loc-chip__label">{t('Farm location')}</span>
                <span className="wx-loc-chip__name">{placeName}</span>
              </span>
              <span className="wx-loc-chip__change">{t('Change')}</span>
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => load({ fresh: true })}
              disabled={refreshing}
            >
              {refreshing ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  {t('Refreshing…')}
                </>
              ) : (
                <>
                  <RefreshCw size={16} aria-hidden="true" />
                  {t('Refresh')}
                </>
              )}
            </button>
            <p className="wx-head-actions__stamp tiny muted">
              {t('Updated {when}', {
                when: weather.fetchedAt ? relativeUpdated(weather.fetchedAt) : t('recently'),
              })}
              {weather.cached ? t(' · short server cache') : ''}
            </p>
          </div>
        ) : null}
      </header>

      {isUnconfigured ? (
        <SetupState
          checking={checkingSetup}
          error={setupError}
          stillOff={setupStillOff}
          onCheck={handleCheckSetup}
        />
      ) : state.phase === 'loading' ? (
        <LoadingState placeName={loadingPlace} />
      ) : state.phase === 'error' ? (
        <WeatherError error={state.error} onRetry={() => {
          hasDataRef.current = false;
          setState({ phase: 'loading', data: null, error: null });
          load();
        }} />
      ) : !hasLocation ? (
        <section className="card wx-loc-card" aria-labelledby="wx-loc-title">
          <div className="wx-loc-card__intro">
            <span className="gate-card__icon" aria-hidden="true">
              <MapPin size={26} />
            </span>
            <div className="stack-8">
              <span className="eyebrow eyebrow--accent">{t('Step 1 · Farm location')}</span>
              <h2 id="wx-loc-title" className="card__title">
                {t('Choose your farm’s town or district')}
              </h2>
              <p className="muted">
                {t('Forecast, advisories and daily weather history follow one saved place. Search once here; change it any time later without affecting your soil tests.')}
              </p>
            </div>
          </div>
          {data?.suggestedQuery ? (
            <div className="alert alert--info">
              <MapPin size={16} aria-hidden="true" />
              <span>
                {t('Your profile lists “{place}”. Pick the matching place below or search another town.', {
                  place: data.suggestedQuery,
                })}
              </span>
            </div>
          ) : null}
          <LocationSearch
            key={data?.suggestedQuery || 'wx-location-search'}
            initialQuery={data?.suggestedQuery || ''}
            onSaved={handleLocationSaved}
            autoFocus
          />
        </section>
      ) : weather ? (
        <>
          {refreshError ? (
            <div className="alert alert--error wx-refresh-error" role="alert">
              <CircleAlert size={17} aria-hidden="true" />
              <span className="grow">{localize(refreshError)}</span>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => load({ fresh: true })}
                disabled={refreshing}
              >
                {t('Try again')}
              </button>
            </div>
          ) : null}
          <WeatherDashboard data={{ ...data, weather }} />
          <LocationPickerModal
            open={pickerOpen}
            onClose={() => setPickerOpen(false)}
            onSaved={handleLocationSaved}
            currentName={placeName}
          />
        </>
      ) : (
        <WeatherError
          error={{ message: t('Weather data was empty. Please try again in a moment.') }}
          onRetry={() => load()}
        />
      )}
    </div>
  );
}

function LoadingState({ placeName }) {
  const { t } = useI18n();
  return (
    <div className="stack-24" aria-busy="true">
      <div className="card">
        <div className="loading-block" role="status" aria-live="polite">
          <span className="spinner spinner--lg" aria-hidden="true" />
          <div>
            <strong>
              {placeName
                ? t('Reading the weather for {place}…', { place: placeName })
                : t('Reading the weather for your field…')}
            </strong>
            <p className="small">
              {t('Fetching current conditions, hourly and 10-day forecasts, past 24 hours and advisories.')}
            </p>
          </div>
        </div>
      </div>
      <div className="wx-skeleton-grid" aria-hidden="true">
        <div className="card wx-skeleton wx-skeleton--hero" />
        <div className="card wx-skeleton" />
        <div className="card wx-skeleton" />
      </div>
    </div>
  );
}

function WeatherError({ error, onRetry }) {
  const { t } = useI18n();
  const code = error?.code || '';
  const message = error?.message || 'Weather could not be loaded right now. Please try again.';
  return (
    <ErrorCard message={message} onRetry={onRetry}>
      {code === 'WEATHER_KEY_INVALID' ? (
        <p className="small muted wx-error-note">
          {t('Check that GOOGLE_WEATHER_API_KEY in the server .env is a Google Weather API key with the Weather API enabled, then restart the Node server.')}
        </p>
      ) : code === 'WEATHER_BUSY' || code === 'WEATHER_UNAVAILABLE' ? (
        <p className="small muted wx-error-note">
          {t('Google Weather did not answer in time. Existing advisories and saved history will return as soon as the service is reachable.')}
        </p>
      ) : null}
    </ErrorCard>
  );
}

function SetupState({ checking, error, stillOff, onCheck }) {
  const { t, localize } = useI18n();
  return (
    <section className="card gate-card wx-setup" aria-labelledby="wx-setup-title">
      <span className="gate-card__icon" aria-hidden="true">
        <CloudOff size={26} />
      </span>
      <div className="stack-8">
        <span className="eyebrow eyebrow--accent">{t('Weather setup')}</span>
        <h2 id="wx-setup-title" className="card__title">
          {t('Connect Google Weather to see field weather')}
        </h2>
        <p className="muted">
          {t('Add your Google Weather API key to the server’s .env file as GOOGLE_WEATHER_API_KEY, save it, and restart the Node server. Then check again here. The key stays on the server and is never sent to this page.')}
        </p>
      </div>

      {error ? (
        <div className="alert alert--error" role="alert">
          <CircleAlert size={16} aria-hidden="true" />
          <span>{localize(error)}</span>
        </div>
      ) : null}

      {stillOff ? (
        <div className="alert alert--info" role="status">
          <CircleAlert size={16} aria-hidden="true" />
          <span>
            {t('The server still reports weather as not configured. Confirm the key is saved under GOOGLE_WEATHER_API_KEY in the server .env and that the Node server was restarted after saving.')}
          </span>
        </div>
      ) : null}

      <div className="row">
        <button type="button" className="btn btn--lg" onClick={onCheck} disabled={checking}>
          {checking ? (
            <>
              <span className="spinner" aria-hidden="true" />
              {t('Checking server…')}
            </>
          ) : (
            <>
              <RefreshCw size={17} aria-hidden="true" />
              {t('Check again')}
            </>
          )}
        </button>
      </div>

      <ul className="wx-setup__list">
        {SETUP_POINTS.map(({ icon: Icon, title, text }) => (
          <li key={title}>
            <span className="wx-setup__icon" aria-hidden="true">
              <Icon size={19} />
            </span>
            <div>
              <strong>{t(title)}</strong>
              <p className="small muted">{t(text)}</p>
            </div>
          </li>
        ))}
      </ul>

      <p className="wx-setup__foot tiny muted">
        <CheckCircle2 size={14} aria-hidden="true" />
        <span>
          {t('Once configured, the weather page asks for your farm town once and reuses it, just like your soil profile.')}
        </span>
      </p>
    </section>
  );
}
