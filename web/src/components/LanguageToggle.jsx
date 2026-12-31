import { useI18n } from '../i18n/index.jsx';

/**
 * Compact EN / हिं switch. `tone="dark"` is for the forest-green sidebar and
 * drawer; the default light tone sits on parchment, cards and the landing nav.
 */
export function LanguageToggle({ tone = 'light', className = '' }) {
  const { locale, setLocale, t } = useI18n();
  const classes = `lang-toggle lang-toggle--${tone}${className ? ` ${className}` : ''}`;

  return (
    <div className={classes} role="group" aria-label={t('App language')}>
      <button
        type="button"
        className={`lang-toggle__btn${locale === 'en' ? ' is-active' : ''}`}
        aria-pressed={locale === 'en'}
        aria-label={t('Read the app in English')}
        lang="en"
        onClick={() => setLocale('en')}
      >
        EN
      </button>
      <button
        type="button"
        className={`lang-toggle__btn${locale === 'hi' ? ' is-active' : ''}`}
        aria-pressed={locale === 'hi'}
        aria-label={t('Read the app in Hindi')}
        lang="hi"
        onClick={() => setLocale('hi')}
      >
        हिं
      </button>
    </div>
  );
}
