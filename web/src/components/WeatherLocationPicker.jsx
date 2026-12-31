import { useEffect, useRef, useState } from 'react';
import { CircleAlert, MapPin, Search, X } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useI18n } from '../i18n/index.jsx';

function placeSubtitle(result) {
  const parts = [result.admin1, result.country].filter(Boolean);
  const seen = new Set([String(result.place || '').toLowerCase()]);
  const unique = [];
  for (const part of parts) {
    const key = part.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(part);
  }
  return unique.join(', ');
}

export function LocationSearch({ initialQuery = '', onSaved, autoFocus = false }) {
  const { t, localize } = useI18n();
  const [query, setQuery] = useState(initialQuery);
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState({ status: 'idle', results: [], error: '' });
  const [savingKey, setSavingKey] = useState('');
  const [saveError, setSaveError] = useState('');
  const seqRef = useRef(0);

  useEffect(() => {
    const q = query.trim().replace(/\s+/g, ' ');
    if (q.length < 2) {
      seqRef.current += 1;
      setSearch({ status: 'idle', results: [], error: '' });
      return undefined;
    }
    const seq = seqRef.current + 1;
    seqRef.current = seq;
    setSearch((previous) => ({ ...previous, status: 'searching', error: '' }));
    const timer = setTimeout(() => {
      apiRequest(`/weather/search?q=${encodeURIComponent(q)}`)
        .then((data) => {
          if (seqRef.current !== seq) return;
          setSearch({ status: 'done', results: data.results || [], error: '' });
        })
        .catch((error) => {
          if (seqRef.current !== seq) return;
          setSearch({
            status: 'error',
            results: [],
            error: error.message || 'Location search is not available right now.',
          });
        });
    }, 380);
    return () => clearTimeout(timer);
  }, [query, attempt]);

  async function choosePlace(result, key) {
    if (savingKey) return;
    setSavingKey(key);
    setSaveError('');
    try {
      const data = await apiRequest('/weather/location', {
        method: 'PUT',
        body: {
          name: result.name,
          latitude: result.latitude,
          longitude: result.longitude,
          ...(result.timezone ? { timezone: result.timezone } : {}),
        },
      });
      onSaved(data.location);
    } catch (error) {
      setSaveError(error.message || 'That place could not be saved. Please try another.');
    } finally {
      setSavingKey('');
    }
  }

  const trimmed = query.trim();
  return (
    <div className="wx-place-search">
      <div className="field">
        <label className="field__label" htmlFor="wx-place-search">
          <span>{t('Town, city or district')}</span>
        </label>
        <div className="wx-search-box">
          <Search size={17} aria-hidden="true" />
          <input
            id="wx-place-search"
            name="wx-place-search"
            className="input wx-search-input"
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('e.g. Nashik, Karnal, Ludhiana')}
            autoComplete="off"
            maxLength={80}
            autoFocus={autoFocus}
            aria-describedby="wx-place-hint"
          />
          {query ? (
            <button
              type="button"
              className="wx-search-clear"
              onClick={() => setQuery('')}
              aria-label={t('Clear search')}
            >
              <X size={15} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <p className="field__hint" id="wx-place-hint">
          {t('Type at least 2 letters. Indian places are listed first.')}
        </p>
      </div>

      {saveError ? (
        <div className="alert alert--error" role="alert">
          <CircleAlert size={16} aria-hidden="true" />
          <span>{localize(saveError)}</span>
        </div>
      ) : null}

      <div className="wx-place-results" aria-live="polite">
        {search.status === 'idle' && trimmed.length === 1 ? (
          <p className="small muted wx-place-status">{t('Keep typing to search places.')}</p>
        ) : null}

        {search.status === 'searching' ? (
          <div className="wx-place-status" role="status">
            <span className="spinner" aria-hidden="true" />
            <span>{t('Searching places…')}</span>
          </div>
        ) : null}

        {search.status === 'error' ? (
          <div className="alert alert--error" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            <span className="grow">{localize(search.error)}</span>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setAttempt((value) => value + 1)}
            >
              {t('Try again')}
            </button>
          </div>
        ) : null}

        {search.status === 'done' && search.results.length === 0 ? (
          <div className="wx-place-empty">
            <strong>{t('No places matched “{query}”.', { query: trimmed })}</strong>
            <p className="small muted">{t('Try a nearby town or district name, or check the spelling.')}</p>
          </div>
        ) : null}

        {search.status === 'done' && search.results.length > 0 ? (
          <ul className="wx-place-list">
            {search.results.map((result) => {
              const key = `${result.latitude},${result.longitude}`;
              const subtitle = placeSubtitle(result);
              return (
                <li key={key}>
                  <button
                    type="button"
                    className="wx-place"
                    onClick={() => choosePlace(result, key)}
                    disabled={Boolean(savingKey)}
                  >
                    <span className="wx-place__pin" aria-hidden="true">
                      <MapPin size={16} />
                    </span>
                    <span className="wx-place__text">
                      <span className="wx-place__name">{result.place || result.name}</span>
                      {subtitle ? <span className="wx-place__sub small muted">{subtitle}</span> : null}
                    </span>
                    {savingKey === key ? (
                      <span className="spinner" aria-hidden="true" />
                    ) : (
                      <span className="wx-place__pick small">{t('Use this place')}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>

      <p className="tiny muted wx-place-note">
        {t('Place search uses Open-Meteo. Only the place you choose, its coordinates and timezone are saved to your profile.')}
      </p>
    </div>
  );
}

export function LocationPickerModal({ open, onClose, onSaved, currentName }) {
  const { t } = useI18n();
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-scrim"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal wx-loc-modal" role="dialog" aria-modal="true" aria-labelledby="wx-loc-title">
        <div className="row row--between">
          <div className="card__title-group">
            <span className="eyebrow">{t('Farm location')}</span>
            <h2 id="wx-loc-title" className="modal__title">
              {t('Change location')}
            </h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Close location picker')}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <p className="small muted wx-loc-modal__text">
          {currentName
            ? t('Weather is currently set for {place}. Search for the town or district closest to your field. Forecast, advisories and daily history will follow the new place.', { place: currentName })
            : t('Search for the town or district closest to your field. Forecast, advisories and daily history will follow the new place.')}
        </p>
        <LocationSearch initialQuery="" onSaved={onSaved} autoFocus />
      </div>
    </div>
  );
}
