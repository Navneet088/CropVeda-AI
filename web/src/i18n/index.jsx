import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import dictionary from './hi.js';
import {
  detectLocale,
  getLocale,
  localeFromPreference,
  normalizeLocale,
  readStoredLocale,
  setActiveLocale,
  storeLocale,
} from './locale.js';
import { localizeServerMessage } from './server.js';

const I18nContext = createContext(null);

const TITLES = {
  en: 'CropVeda AI — soil, crop and weather advisory for your farm',
  hi: 'CropVeda AI — आपके खेत के लिए मिट्टी, फसल और मौसम की सलाह',
};

export function translate(locale, source, params) {
  const key = typeof source === 'string' ? source : String(source ?? '');
  const template = locale === 'hi' ? (dictionary[key] ?? key) : key;
  if (!params) return template;
  return String(template).replace(/\{(\w+)\}/g, (match, name) => {
    const value = params[name];
    return value === undefined || value === null ? match : String(value);
  });
}

// Non-hook translator for helper modules (lib/weather.js, mandi.js, etc.) and
// event handlers. Components should use useI18n().t so they re-render when the
// language changes.
export function t(source, params) {
  return translate(getLocale(), source, params);
}

// Translate an error or status message that may come from the server, a local
// fallback key or a plain string. Unknown messages pass through unchanged.
export function localizeMessageFor(locale, message) {
  if (typeof message !== 'string' || !message) return message || '';
  if (locale !== 'hi') return message;
  const direct = dictionary[message];
  if (direct) return direct;
  return localizeServerMessage(message);
}

export function localizeMessage(message) {
  return localizeMessageFor(getLocale(), message);
}

export function I18nProvider({ children }) {
  const [locale, setLocaleState] = useState(() => {
    const initial = detectLocale();
    setActiveLocale(initial);
    return initial;
  });

  // Keep plain helper modules in step with the render that is about to happen.
  setActiveLocale(locale);

  const setLocale = useCallback((next) => {
    const normalized = normalizeLocale(next);
    setActiveLocale(normalized);
    storeLocale(normalized);
    setLocaleState(normalized);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((previous) => {
      const next = previous === 'hi' ? 'en' : 'hi';
      setActiveLocale(next);
      storeLocale(next);
      return next;
    });
  }, []);

  // On sign-in, follow a saved profile language only when this browser has no
  // explicit choice yet. The toggle always writes an explicit choice.
  const adoptPreference = useCallback((preferredLanguage) => {
    if (readStoredLocale()) return;
    const fromProfile = localeFromPreference(preferredLanguage);
    if (!fromProfile) return;
    setActiveLocale(fromProfile);
    setLocaleState((previous) => (previous === fromProfile ? previous : fromProfile));
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale === 'hi' ? 'hi' : 'en';
    document.title = TITLES[locale];
  }, [locale]);

  const value = useMemo(() => {
    const boundTranslate = (source, params) => translate(locale, source, params);
    const boundLocalize = (message) => localizeMessageFor(locale, message);
    return {
      locale,
      setLocale,
      toggleLocale,
      adoptPreference,
      t: boundTranslate,
      localize: boundLocalize,
    };
  }, [locale, setLocale, toggleLocale, adoptPreference]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n must be used inside I18nProvider.');
  return context;
}
