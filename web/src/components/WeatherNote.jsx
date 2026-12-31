import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, CircleAlert, Languages, RefreshCw, Sparkles } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';
import { hasHindiTranslation, localizedTitle } from '../lib/explanations.js';
import { useI18n } from '../i18n/index.jsx';
import { ExplainContent, useBilingualMode } from './ExplainContent.jsx';

function shortPlace(name, fallback) {
  const text = String(name || '').trim();
  return text.split(',')[0].trim() || fallback;
}

export function WeatherNote({ locationName, weatherKey }) {
  const { locale, t, localize } = useI18n();
  const [both, setBoth] = useBilingualMode();
  const [explanation, setExplanation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestRef = useRef({ id: 0, controller: null });

  const generate = useCallback(async ({ keepExisting = false } = {}) => {
    requestRef.current.controller?.abort();
    const controller = new AbortController();
    const id = requestRef.current.id + 1;
    requestRef.current = { id, controller };
    if (!keepExisting) setExplanation(null);
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/weather/explanation', { method: 'POST', signal: controller.signal });
      if (requestRef.current.id !== id) return;
      setExplanation(data.explanation || null);
      setLoading(false);
    } catch (requestError) {
      if (controller.signal.aborted || requestRef.current.id !== id || requestError?.name === 'AbortError') return;
      setError(requestError.message || 'The weather note could not be written right now. Please try again.');
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    generate({ keepExisting: false });
    return () => requestRef.current.controller?.abort();
  }, [locationName, weatherKey, generate]);

  if (!explanation && loading) {
    return (
      <section className="card explain" aria-labelledby="weather-note-title" aria-busy="true">
        <header className="explain__head">
          <div className="card__title-group">
            <span className="eyebrow">
              <BookOpen size={14} aria-hidden="true" />
              {t('Field note')}
            </span>
            <h2 className="explain__title" id="weather-note-title">
              {t('Reading the weather for your field')}
            </h2>
          </div>
          <div className="explain__meta">
            <span className="badge badge--muted">
              <Sparkles size={13} aria-hidden="true" />
              {t('Preparing note')}
            </span>
          </div>
        </header>
        <div className="explain__body">
          <div className="loading-block wx-note-loading" role="status" aria-live="polite">
            <span className="spinner spinner--lg" aria-hidden="true" />
            <div>
              <strong>{t('Writing your field weather note…')}</strong>
              <p className="small">{t('Turning the forecast and advisories into plain-language next steps.')}</p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (!explanation) {
    return (
      <section className="card explain" aria-labelledby="weather-note-title">
        <header className="explain__head">
          <div className="card__title-group">
            <span className="eyebrow">
              <BookOpen size={14} aria-hidden="true" />
              {t('Field note')}
            </span>
            <h2 className="explain__title" id="weather-note-title">
              {t('Weather field note')}
            </h2>
          </div>
        </header>
        <div className="explain__body">
          <div className="alert alert--error" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            <span className="grow">
              {localize(error || 'The weather note could not be written right now.')}
            </span>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => generate({ keepExisting: false })}
              disabled={loading}
            >
              {loading ? <span className="spinner" aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
              {loading ? t('Writing…') : t('Try again')}
            </button>
          </div>
          <p className="tiny muted">
            {t('The forecast, advisories and charts above do not depend on this note and are ready to use.')}
          </p>
        </div>
      </section>
    );
  }

  const isAi = explanation.source === 'ai';
  const notConfigured = explanation.source === 'rules' && explanation.fallbackReason === 'not_configured';
  const aiWasBusy = explanation.source === 'rules' && !notConfigured;
  const canPair = hasHindiTranslation(explanation);
  const place = shortPlace(locationName, t('your farm'));
  const title = localizedTitle(explanation, locale);

  return (
    <section className="card explain wx-note" aria-labelledby="weather-note-title">
      <header className="explain__head">
        <div className="card__title-group">
          <span className="eyebrow">
            <BookOpen size={14} aria-hidden="true" />
            {t('Field note')}
          </span>
          <h2 className="explain__title" id="weather-note-title">
            {title}
          </h2>
        </div>
        <div className="explain__meta">
          {isAi ? (
            <span className="badge badge--good">
              <Sparkles size={13} aria-hidden="true" />
              {t('AI-assisted · {provider}', { provider: explanation.provider })}
            </span>
          ) : (
            <span className="badge badge--muted">
              <BookOpen size={13} aria-hidden="true" />
              {t('Agronomy guide')}
            </span>
          )}
          <button
            type="button"
            className={`btn btn--secondary btn--sm explain__lang-btn${both && canPair ? ' is-active' : ''}`}
            onClick={() => setBoth(!both)}
            aria-pressed={both && canPair}
            disabled={!canPair}
            title={canPair
              ? t('Show this note in Hindi and English together')
              : t('This saved note has no Hindi version yet. Tap “Rewrite note” to generate both languages.')}
          >
            <Languages size={15} aria-hidden="true" />
            {t('Read in both languages')}
          </button>
          {!notConfigured ? (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => generate({ keepExisting: true })}
              disabled={loading}
            >
              {loading ? <span className="spinner" aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
              {loading ? t('Rewriting…') : t('Rewrite note')}
            </button>
          ) : null}
        </div>
      </header>

      <div className="explain__body">
        {error ? (
          <div className="alert alert--error" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            <span>
              {t('Could not rewrite the note: {error} Showing the previous note.', { error: localize(error) })}
            </span>
          </div>
        ) : null}

        <ExplainContent explanation={explanation} both={both} />

        <p className="explain__foot tiny muted">
          {isAi
            ? t('AI-assisted explanation ({provider})', { provider: explanation.provider })
            : aiWasBusy
              ? t('The live AI note was unavailable, so this uses the built-in agronomy guide')
              : t('Written from the CropVeda AI agronomy guide')}
          {' · '}
          {t('Based on the forecast for {place} and the advisories shown above. It is a decision aid — official warnings and local field conditions come first.', { place })}
          {explanation.generatedAt ? ` · ${formatDateTime(explanation.generatedAt)}` : ''}.
        </p>
      </div>
    </section>
  );
}
