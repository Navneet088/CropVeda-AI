// Locale state shared by React components and plain helper modules. The
// provider keeps `activeLocale` in sync before children render, so helpers such
// as formatDate() and weather labels always follow the visible language.

const STORAGE_KEY = 'cropveda.locale';

let activeLocale = 'en';

export function normalizeLocale(value) {
  return value === 'hi' ? 'hi' : 'en';
}

export function getLocale() {
  return activeLocale;
}

export function setActiveLocale(locale) {
  activeLocale = normalizeLocale(locale);
}

export function intlLocale() {
  return activeLocale === 'hi' ? 'hi-IN' : 'en-IN';
}

export function readStoredLocale() {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === 'hi' || value === 'en' ? value : null;
  } catch {
    return null;
  }
}

export function storeLocale(locale) {
  try {
    window.localStorage.setItem(STORAGE_KEY, normalizeLocale(locale));
  } catch {
    // Private mode or blocked storage: the choice still lasts for this visit.
  }
}

export function localeFromPreference(preferredLanguage) {
  const tag = String(preferredLanguage || '').toLowerCase();
  if (tag.startsWith('hi')) return 'hi';
  if (tag.startsWith('en')) return 'en';
  return null;
}

export function detectLocale() {
  const stored = readStoredLocale();
  if (stored) return stored;
  try {
    const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
    const preferred = languages.find(Boolean) || 'en';
    return String(preferred).toLowerCase().startsWith('hi') ? 'hi' : 'en';
  } catch {
    return 'en';
  }
}
