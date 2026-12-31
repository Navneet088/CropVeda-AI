// Helpers for the bilingual AI notes. Every new explanation stores English at
// the top level plus `translations.hi` with the same structure; older saved
// notes may only carry English, so callers check hasHindiTranslation() first.

const BOTH_KEY = 'cropveda.explainBoth';

export function hasHindiTranslation(explanation) {
  const hi = explanation?.translations?.hi;
  return Boolean(
    hi
    && typeof hi.title === 'string'
    && typeof hi.summary === 'string'
    && Array.isArray(hi.sections)
    && Array.isArray(hi.actions),
  );
}

// Build the view for one language. English is the stored canonical copy; the
// Hindi view fills purpose/howToUse/safety from the aligned Hindi medicine
// items while keeping the active-ingredient name and type from English.
export function explanationVariant(explanation, lang) {
  if (!explanation) return null;
  const english = {
    lang: 'en',
    title: explanation.title || '',
    summary: explanation.summary || '',
    sections: Array.isArray(explanation.sections) ? explanation.sections : [],
    actions: Array.isArray(explanation.actions) ? explanation.actions : [],
    medicines: Array.isArray(explanation.medicines) ? explanation.medicines : [],
  };
  if (lang !== 'hi' || !hasHindiTranslation(explanation)) return english;
  const hi = explanation.translations.hi;
  const hiMedicines = Array.isArray(hi.medicines) ? hi.medicines : [];
  return {
    lang: 'hi',
    title: hi.title,
    summary: hi.summary,
    sections: hi.sections,
    actions: hi.actions,
    medicines: english.medicines.map((medicine, index) => ({
      ...medicine,
      ...(hiMedicines[index] || {}),
    })),
  };
}

// Title in the active app language, falling back to English for legacy notes.
export function localizedTitle(explanation, locale) {
  return explanationVariant(explanation, locale).title;
}

export function readExplainBoth() {
  try {
    return window.localStorage.getItem(BOTH_KEY) === '1';
  } catch {
    return false;
  }
}

export function storeExplainBoth(value) {
  try {
    window.localStorage.setItem(BOTH_KEY, value ? '1' : '0');
  } catch {
    // Storage blocked: the toggle still works for this visit.
  }
}
