import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronRight,
  CircleAlert,
  Leaf,
  MapPin,
  Plus,
  ShieldCheck,
  Tractor,
  Wheat,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { intlLocale } from '../i18n/locale.js';
import { apiRequest } from '../lib/api.js';
import { languageLabel } from '../lib/constants.js';
import { formatDateTime, formatPct, formatScore, healthTone, initialsOf } from '../lib/format.js';
import { HorizonArt } from '../components/HorizonArt.jsx';
import { WeatherPeek } from '../components/WeatherPeek.jsx';

const STEP_NUMBERS = ['01', '02', '03'];

export function OverviewPage() {
  const { user, config } = useAuth();
  const { t, localize } = useI18n();
  const [state, setState] = useState({ loading: true, error: null, active: null, recent: [] });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ ...previous, loading: true, error: null }));
    Promise.all([
      apiRequest('/analyses/active', { signal: controller.signal }),
      apiRequest('/analyses?page=1&limit=4', { signal: controller.signal }),
    ])
      .then(([activeResponse, listResponse]) => {
        setState({
          loading: false,
          error: null,
          active: activeResponse.analysis || null,
          recent: listResponse.items || [],
        });
      })
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setState({ loading: false, error, active: null, recent: [] });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? t('Good morning') : hour < 17 ? t('Good afternoon') : t('Good evening');
  const firstName = user.fullName?.trim().split(/\s+/)[0] || '';
  const today = new Intl.DateTimeFormat(intlLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  return (
    <div className="page">
      <header className="page-head">
        <div className="page-head__text">
          <span className="eyebrow">
            {t('Field desk · {date}', { date: today })}
          </span>
          <h1 className="page-title">
            {firstName ? `${greeting}, ${firstName}` : greeting}
          </h1>
          <p className="lede">
            {t('Read your soil from a photo, match the crops that fit your field readings, plan nutrition with a clear deficiency check and scan a leaf for disease.')}
          </p>
        </div>
        <div className="page-head__actions">
          <Link to="/soil?new=1" className="btn">
            <Plus size={17} aria-hidden="true" />
            {t('New soil test')}
          </Link>
        </div>
      </header>

      {state.error ? (
        <div className="card">
          <div className="alert alert--error" role="alert">
            <CircleAlert size={17} aria-hidden="true" />
            <span className="grow">
              {t('We could not load your field desk right now: {error}', { error: localize(state.error.message) })}
            </span>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              {t('Try again')}
            </button>
          </div>
        </div>
      ) : state.loading ? (
        <div className="card">
          <div className="loading-block" role="status" aria-live="polite">
            <span className="spinner spinner--lg" aria-hidden="true" />
            <div>
              <strong>{t('Opening your field desk…')}</strong>
              <p className="small">{t('Loading your latest soil tests.')}</p>
            </div>
          </div>
        </div>
      ) : (
        <OverviewContent
          active={state.active}
          recent={state.recent}
          user={user}
          weatherEnabled={Boolean(config?.weatherEnabled)}
          mandiEnabled={Boolean(config?.mandiEnabled)}
        />
      )}
    </div>
  );
}

function OverviewContent({ active, recent, user, weatherEnabled, mandiEnabled }) {
  const { t } = useI18n();
  const progress = active?.progress || { soil: false, crop: false, fertilizer: false };
  const soil = active?.soil?.result;
  const crop = active?.crop?.result;
  const fert = active?.fertilizer?.result;

  let title = t('Start with one clear soil photo');
  let lede = t('Snap a close-up of your topsoil. CropVeda AI names the soil type, shows what the model looked at and explains what it means for your field.');
  let next = { to: '/soil?new=1', label: t('Start with a soil photo') };
  let stateLabel = t('Not started');

  if (active) {
    if (active.status === 'complete') {
      title = soil?.soilType ? t(soil.soilType) : t('Test complete');
      lede = t('{crop} ranked first for your field, with {fertilizer} recommended and a soil health score of {score} out of 100.', {
        crop: crop?.recommendedCropLabel ? t(crop.recommendedCropLabel) : t('Crop'),
        fertilizer: fert?.fertilizer ? t(fert.fertilizer) : t('a fertilizer'),
        score: formatScore(active.health?.score),
      });
      next = { to: `/soil?a=${active.id}`, label: t('Open this test') };
      stateLabel = t('Complete');
    } else if (progress.crop) {
      title = soil?.soilType ? t(soil.soilType) : t('Draft in progress');
      lede = t('{crop} is your top crop match. One step is left: the fertilizer and deficiency check.', {
        crop: crop?.recommendedCropLabel ? t(crop.recommendedCropLabel) : t('A crop'),
      });
      next = { to: `/fertilizer?a=${active.id}`, label: t('Finish fertilizer check') };
      stateLabel = t('Draft');
    } else {
      title = soil?.soilType ? t(soil.soilType) : t('Draft in progress');
      lede = t('Soil type is ready with {pct} confidence. Add your N, P, K, pH and weather readings next to match crops.', {
        pct: formatPct(soil?.confidence),
      });
      next = { to: `/crop?a=${active.id}`, label: t('Continue to crop match') };
      stateLabel = t('Draft');
    }
  }

  const steps = [
    {
      key: 'soil',
      title: t('Soil health type'),
      done: Boolean(progress.soil),
      summary: progress.soil
        ? t('{soil} · {pct} confidence', { soil: t(soil?.soilType || ''), pct: formatPct(soil?.confidence) })
        : t('Upload or take a photo of your topsoil'),
      to: active ? `/soil?a=${active.id}` : '/soil?new=1',
    },
    {
      key: 'crop',
      title: t('Crop match'),
      done: Boolean(progress.crop),
      summary: progress.crop
        ? t('{crop} ranked first of 22 crops', { crop: t(crop?.recommendedCropLabel || '') })
        : t('Enter N, P, K, pH, temperature, humidity and rainfall'),
      to: active && progress.soil ? `/crop?a=${active.id}` : null,
    },
    {
      key: 'fertilizer',
      title: t('Fertilizer & deficiency check'),
      done: Boolean(progress.fertilizer),
      summary: progress.fertilizer
        ? t('{fertilizer} · health score {score}/100', {
          fertilizer: t(fert?.fertilizer || ''),
          score: formatScore(active?.health?.score),
        })
        : t('Seven-parameter deficiency check with SHAP reasoning'),
      to: active && progress.crop ? `/fertilizer?a=${active.id}` : null,
    },
  ];

  return (
    <div className="overview-grid">
      <div className="stack-24">
        <section className="current-card" aria-labelledby="current-test-title">
          <HorizonArt className="current-card__art" />
          <div className="current-card__body">
            <div className="row row--between">
              <span className="eyebrow eyebrow--light">{t('Current test')}</span>
              <span className="badge badge--light">{stateLabel}</span>
            </div>
            <div className="stack-12">
              <h2 id="current-test-title" className="current-card__title">
                {title}
              </h2>
              <p className="current-card__lede">{lede}</p>
            </div>

            <ol className="flow-list">
              {steps.map((step, index) => {
                const inner = (
                  <>
                    <span className={`flow-step__marker${step.done ? ' is-done' : ''}`} aria-hidden="true">
                      {step.done ? <Check size={15} strokeWidth={2.6} /> : STEP_NUMBERS[index]}
                    </span>
                    <span className="flow-step__text">
                      <span className="flow-step__title">{step.title}</span>
                      <span className="flow-step__summary">{step.summary}</span>
                    </span>
                    {step.to ? <ChevronRight size={18} aria-hidden="true" className="flow-step__chevron" /> : null}
                  </>
                );
                return (
                  <li key={step.key}>
                    {step.to ? (
                      <Link to={step.to} className="flow-step">
                        {inner}
                      </Link>
                    ) : (
                      <span className="flow-step is-locked" aria-disabled="true">
                        {inner}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>

            <div className="row">
              <Link to={next.to} className="btn btn--cream btn--lg">
                {next.label}
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
              {active ? (
                <Link to="/history" className="btn btn--ghost-light">
                  {t('All tests')}
                </Link>
              ) : null}
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="recent-title">
          <div className="card__head">
            <div className="card__title-group">
              <span className="eyebrow">{t('Saved tests')}</span>
              <h2 id="recent-title" className="card__title">
                {t('Recent soil tests')}
              </h2>
            </div>
            <Link to="/history" className="btn btn--ghost btn--sm">
              {t('View all')}
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          {recent.length ? (
            <ul className="recent-list">
              {recent.map((item) => (
                <li key={item.id}>
                  <Link to={`/soil?a=${item.id}`} className="recent-item">
                    <span className="recent-item__main">
                      <span className="recent-item__title">{item.soilType ? t(item.soilType) : t('Soil test')}</span>
                      <span className="recent-item__sub small muted">
                        {item.recommendedCropLabel
                          ? item.recommendedFertilizer
                            ? t('{crop} · {fertilizer}', {
                              crop: t(item.recommendedCropLabel),
                              fertilizer: t(item.recommendedFertilizer),
                            })
                            : t(item.recommendedCropLabel)
                          : item.soilConfidence !== null
                            ? t('{pct} confidence · crop step pending', { pct: formatPct(item.soilConfidence) })
                            : t('Draft')}
                      </span>
                    </span>
                    <span className="recent-item__side">
                      {item.healthScore !== null ? (
                        <span className={`badge badge--${healthTone(item.healthStatus)}`}>
                          {formatScore(item.healthScore)} · {t(item.healthStatus || '')}
                        </span>
                      ) : item.status === 'complete' ? (
                        <span className="badge badge--good">{t('Complete')}</span>
                      ) : (
                        <span className="badge badge--warn">{t('Draft')}</span>
                      )}
                      <span className="recent-item__date mono tiny muted">{formatDateTime(item.createdAt)}</span>
                    </span>
                    <ChevronRight size={18} aria-hidden="true" className="recent-item__chevron" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="recent-empty">
              <p className="muted">
                {t('Tests you run will be listed here, with the soil type, crop match and health score ready to reopen.')}
              </p>
            </div>
          )}
        </section>
      </div>

      <div className="stack-24">
        <WeatherPeek weatherEnabled={weatherEnabled} />

        {mandiEnabled ? (
          <section className="card mandi-peek" aria-labelledby="mandi-peek-title">
            <div className="mandi-peek__strip" aria-hidden="true">
              <img src="/grains/wheat.webp" alt="" width="640" height="480" loading="lazy" />
              <img src="/grains/mustard.webp" alt="" width="640" height="480" loading="lazy" />
              <img src="/grains/chana.webp" alt="" width="640" height="480" loading="lazy" />
              <img src="/grains/rice.webp" alt="" width="640" height="480" loading="lazy" />
            </div>
            <div className="mandi-peek__head">
              <span className="mandi-peek__icon" aria-hidden="true">
                <Wheat size={20} />
              </span>
              <div className="card__title-group">
                <span className="eyebrow">{t('Mandi Bhav')}</span>
                <h2 id="mandi-peek-title" className="card__title">
                  {t('Anaaj rates & sale basket')}
                </h2>
              </div>
            </div>
            <p className="small muted">
              {t('Latest available wholesale mandi rates for 25 anaaj — cereals, pulses and oilseeds — from data.gov.in. Add your produce to the basket to estimate what it could fetch at modal rates.')}
            </p>
            <Link to="/mandi" className="btn btn--secondary btn--block">
              {t('Open Mandi Bhav')}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </section>
        ) : null}

        <section className="card plant-peek" aria-labelledby="plant-peek-title">
          <div className="plant-peek__head">
            <span className="plant-peek__icon" aria-hidden="true">
              <Leaf size={20} />
            </span>
            <div className="card__title-group">
              <span className="eyebrow">{t('Leaf check')}</span>
              <h2 id="plant-peek-title" className="card__title">
                {t('Plant disease detection')}
              </h2>
            </div>
          </div>
          <p className="small muted">
            {t('Photograph one leaf to name the crop and likely disease, see the top five matches and get a plain guide on what to check and do next. Healthy leaves are recognised too.')}
          </p>
          <Link to="/plant-disease" className="btn btn--secondary btn--block">
            {t('Scan a leaf')}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>

        <section className="card" aria-labelledby="profile-title">
          <div className="card__head">
            <div className="card__title-group">
              <span className="eyebrow">{t('Field profile')}</span>
              <h2 id="profile-title" className="card__title">
                {user.fullName}
              </h2>
            </div>
          </div>
          <div className="profile-card">
            <div className="profile-card__top">
              <span className="avatar avatar--lg" aria-hidden="true">
                {initialsOf(user.fullName)}
              </span>
              <div className="stack-8">
                <span className="small muted">{user.email}</span>
                <span className="badge badge--neutral">{languageLabel(user.preferredLanguage)}</span>
              </div>
            </div>
            <dl className="profile-facts">
              <div>
                <dt>
                  <MapPin size={15} aria-hidden="true" />
                  {t('Location')}
                </dt>
                <dd>{user.location || <span className="muted">{t('Not added yet')}</span>}</dd>
              </div>
              <div>
                <dt>
                  <Tractor size={15} aria-hidden="true" />
                  {t('Farm')}
                </dt>
                <dd>{user.farmName || <span className="muted">{t('Not added yet')}</span>}</dd>
              </div>
            </dl>
            <Link to="/settings" className="btn btn--secondary btn--block">
              {t('Edit profile')}
            </Link>
          </div>
        </section>

        <section className="card" aria-labelledby="how-title">
          <div className="card__head">
            <div className="card__title-group">
              <span className="eyebrow">{t('How it works')}</span>
              <h2 id="how-title" className="card__title">
                {t('Three steps, one field record')}
              </h2>
            </div>
          </div>
          <ol className="how-list">
            <li>
              <span className="how-list__num mono">01</span>
              <div>
                <strong>{t('Read the soil')}</strong>
                <p className="small muted">{t('A photo gives the soil type and a Grad-CAM view of what the model saw.')}</p>
              </div>
            </li>
            <li>
              <span className="how-list__num mono">02</span>
              <div>
                <strong>{t('Match crops')}</strong>
                <p className="small muted">{t('Seven field readings rank the five crops that fit best.')}</p>
              </div>
            </li>
            <li>
              <span className="how-list__num mono">03</span>
              <div>
                <strong>{t('Plan nutrition')}</strong>
                <p className="small muted">{t('A deficiency check, a fertilizer match and SHAP reasons in plain words.')}</p>
              </div>
            </li>
          </ol>
          <p className="how-note tiny muted">
            <ShieldCheck size={15} aria-hidden="true" />
            {t('Photos and charts clear automatically after a short time. Saved scores and notes stay with your account.')}
          </p>
        </section>
      </div>
    </div>
  );
}
