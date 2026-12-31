import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CloudOff, CloudSun, Droplets, MapPin, RefreshCw, Wind } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import {
  conditionLabel,
  formatPercent,
  formatRainMm,
  formatTemp,
  formatTempC,
  formatWindKmh,
  isNum,
} from '../lib/weather.js';
import { useI18n } from '../i18n/index.jsx';
import { WeatherIcon } from './WeatherIcon.jsx';

function shortPlace(name) {
  const text = String(name || '').trim();
  return text.split(',')[0].trim();
}

export function WeatherPeek({ weatherEnabled }) {
  const { locale, t } = useI18n();
  const [state, setState] = useState({
    loading: Boolean(weatherEnabled),
    data: weatherEnabled ? null : { configured: false, location: null, weather: null },
    error: null,
  });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!weatherEnabled) {
      setState({ loading: false, data: { configured: false, location: null, weather: null }, error: null });
      return undefined;
    }
    const controller = new AbortController();
    setState((previous) => ({ ...previous, loading: true, error: null }));
    apiRequest('/weather', { signal: controller.signal })
      .then((data) => {
        setState({ loading: false, data, error: null });
      })
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setState({ loading: false, data: null, error });
      });
    return () => controller.abort();
  }, [weatherEnabled, reloadKey]);

  if (state.loading) {
    return (
      <section className="card wx-peek" aria-label={t('Field weather')}>
        <div className="wx-peek__head">
          <span className="eyebrow">
            <CloudSun size={14} aria-hidden="true" />
            {t('Field weather')}
          </span>
        </div>
        <div className="wx-peek__wait" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <span className="small muted">{t('Loading local weather…')}</span>
        </div>
      </section>
    );
  }

  if (state.error) {
    return (
      <section className="card wx-peek" aria-label={t('Field weather')}>
        <div className="wx-peek__head">
          <span className="eyebrow">
            <CloudSun size={14} aria-hidden="true" />
            {t('Field weather')}
          </span>
        </div>
        <div className="wx-peek__quiet">
          <span className="wx-peek__quiet-icon" aria-hidden="true">
            <CloudOff size={20} />
          </span>
          <div className="grow">
            <strong>{t('Weather could not load')}</strong>
            <p className="small muted">{t('Open the weather page to try again.')}</p>
          </div>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            <RefreshCw size={14} aria-hidden="true" />
            {t('Try again')}
          </button>
          <Link to="/weather" className="btn btn--ghost btn--sm">
            {t('Open weather')}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </section>
    );
  }

  const data = state.data;

  if (!data?.configured) {
    return (
      <section className="card wx-peek" aria-labelledby="wx-peek-setup-title">
        <div className="wx-peek__head">
          <span className="eyebrow">
            <CloudSun size={14} aria-hidden="true" />
            {t('Field weather')}
          </span>
        </div>
        <div className="wx-peek__quiet">
          <span className="wx-peek__quiet-icon" aria-hidden="true">
            <CloudSun size={20} />
          </span>
          <div className="grow">
            <strong id="wx-peek-setup-title">{t('Weather is not set up yet')}</strong>
            <p className="small muted">
              {t('Add GOOGLE_WEATHER_API_KEY on the server to see local conditions and advisories here.')}
            </p>
          </div>
        </div>
        <Link to="/weather" className="btn btn--secondary btn--sm wx-peek__wide-btn">
          {t('Weather setup')}
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </section>
    );
  }

  if (!data.location || !data.weather) {
    return (
      <section className="card wx-peek" aria-labelledby="wx-peek-place-title">
        <div className="wx-peek__head">
          <span className="eyebrow">
            <CloudSun size={14} aria-hidden="true" />
            {t('Field weather')}
          </span>
        </div>
        <div className="wx-peek__quiet">
          <span className="wx-peek__quiet-icon" aria-hidden="true">
            <MapPin size={20} />
          </span>
          <div className="grow">
            <strong id="wx-peek-place-title">{t('Set your farm location')}</strong>
            <p className="small muted">
              {data.suggestedQuery
                ? t('We can start from “{place}”. Choose your town once for rain timing and advisories.', {
                  place: data.suggestedQuery,
                })
                : t('Choose your town once for local rain timing, advisories and daily weather history.')}
            </p>
          </div>
        </div>
        <Link to="/weather" className="btn wx-peek__wide-btn">
          <MapPin size={15} aria-hidden="true" />
          {t('Choose location')}
        </Link>
      </section>
    );
  }

  const weather = data.weather;
  const current = weather.current || {};
  const today = weather.today || null;
  const rain = weather.rainOutlook || null;
  const top = weather.advisories?.[0] || null;
  const fullName = weather.location?.name || data.location.name || t('Saved place');
  const topTitle = top ? (locale === 'hi' ? top.titleHi || top.title : top.title) : '';
  const topWindow = top ? (locale === 'hi' ? top.windowHi || top.window : top.window) : '';

  return (
    <section className="card wx-peek" aria-labelledby="wx-peek-title">
      <div className="wx-peek__head">
        <span className="eyebrow">
          <CloudSun size={14} aria-hidden="true" />
          {t('Field weather')}
        </span>
        <Link to="/weather" className="btn btn--ghost btn--sm wx-peek__link" aria-label={t('Open the weather page')}>
          {t('Open')}
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      <h2 id="wx-peek-title" className="wx-peek__place" title={fullName}>
        <MapPin size={13} aria-hidden="true" />
        <span>{shortPlace(fullName) || t('Saved place')}</span>
      </h2>

      <div className="wx-peek__now">
        <span className="wx-peek__icon" aria-hidden="true">
          <WeatherIcon condition={current.condition} isDaytime={current.isDaytime} size={32} strokeWidth={1.7} />
        </span>
        <div className="wx-peek__temp-wrap">
          <span className="wx-peek__temp">{formatTempC(current.temperatureC)}</span>
          <span className="wx-peek__cond">{conditionLabel(current.condition, 'Current conditions')}</span>
        </div>
        <div className="wx-peek__range">
          <span className="wx-peek__range-hi">{formatTemp(today?.maxTempC)}</span>
          <span className="wx-peek__range-lo">{formatTemp(today?.minTempC)}</span>
        </div>
      </div>

      <div className="wx-peek__facts">
        <span>
          <Droplets size={14} aria-hidden="true" />
          {t('{pct} rain chance', { pct: formatPercent(rain?.maxProbability) })}
        </span>
        {isNum(rain?.totalMm) && rain.totalMm > 0 ? (
          <span>{t('{mm} likely', { mm: formatRainMm(rain.totalMm) })}</span>
        ) : null}
        <span>
          <Wind size={14} aria-hidden="true" />
          {formatWindKmh(current.wind?.speedKmh)}
        </span>
      </div>

      {top ? (
        <div className={`wx-peek__advice wx-peek__advice--${top.severity}`}>
          <span className="wx-peek__dot" aria-hidden="true" />
          <p>
            <strong>{topTitle}</strong>
            {topWindow ? <span className="wx-peek__window"> · {topWindow}</span> : null}
          </p>
        </div>
      ) : (
        <p className="small muted wx-peek__calm">
          {t('No weather stress is flagged for the next 24 hours.')}
        </p>
      )}
    </section>
  );
}
