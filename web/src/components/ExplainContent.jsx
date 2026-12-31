import { useCallback, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import {
  explanationVariant,
  hasHindiTranslation,
  readExplainBoth,
  storeExplainBoth,
} from '../lib/explanations.js';

// Remembers the reader's choice across notes and pages so someone who prefers
// bilingual reports does not have to press the button on every screen.
export function useBilingualMode() {
  const [both, setBothState] = useState(() => readExplainBoth());
  const setBoth = useCallback((next) => {
    storeExplainBoth(next);
    setBothState(next);
  }, []);
  return [both, setBoth];
}

function LanguageChip({ lang }) {
  const { t } = useI18n();
  return (
    <span className={`explain__lang-chip explain__lang-chip--${lang}`} lang={lang === 'hi' ? 'hi' : 'en'}>
      {t(lang === 'hi' ? 'Hindi' : 'English')}
    </span>
  );
}

function ExplainVariant({ variant, showChip = false, showTitle = false }) {
  const { t } = useI18n();
  return (
    <div className="explain__variant" lang={variant.lang === 'hi' ? 'hi' : 'en'}>
      {showChip ? <LanguageChip lang={variant.lang} /> : null}
      {showTitle ? <h3 className="explain__lang-title">{variant.title}</h3> : null}
      <p className="explain__summary">{variant.summary}</p>

      <div className="explain__sections">
        {variant.sections.map((section, index) => (
          <section className="explain__section" key={`${section.heading}-${index}`}>
            <h3>{section.heading}</h3>
            <p>{section.body}</p>
          </section>
        ))}
      </div>

      {variant.medicines.length ? (
        <section className="explain__medicines" aria-label={t('Medicine options')}>
          <div className="explain__medicines-head">
            <span className="eyebrow">{t('Medicine options · active ingredients only')}</span>
            <p className="tiny muted">
              {t('No brand names or fixed doses. Follow the product label and confirm with a local agriculture officer before buying or spraying.')}
            </p>
          </div>
          <div className="medicine-grid">
            {variant.medicines.map((medicine, index) => (
              <article className="medicine-card" key={`${medicine.name}-${index}`}>
                <header className="medicine-card__head">
                  <h3>{medicine.name}</h3>
                  {medicine.type ? <span className="badge badge--muted">{t(medicine.type)}</span> : null}
                </header>
                <dl className="medicine-card__rows">
                  <div>
                    <dt>{t('What it does')}</dt>
                    <dd>{medicine.purpose}</dd>
                  </div>
                  <div>
                    <dt>{t('How to use')}</dt>
                    <dd>{medicine.howToUse}</dd>
                  </div>
                  <div>
                    <dt>{t('Safety')}</dt>
                    <dd>{medicine.safety}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {variant.actions.length ? (
        <div className="explain__actions">
          <span className="eyebrow">{t('Next steps')}</span>
          <ul>
            {variant.actions.map((action, index) => (
              <li key={index}>
                <ArrowRight size={15} aria-hidden="true" />
                <span>{action}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Renders one AI note in the active app language, or in both languages when
 * `both` is on (active language first). Legacy notes without translations.hi
 * show English and a short notice instead of an empty Hindi column.
 */
export function ExplainContent({ explanation, both = false }) {
  const { locale, t } = useI18n();
  if (!explanation) return null;

  const activeLang = locale === 'hi' ? 'hi' : 'en';
  const otherLang = activeLang === 'hi' ? 'en' : 'hi';
  const canPair = hasHindiTranslation(explanation);

  if (!both || !canPair) {
    return (
      <>
        {!canPair && (both || locale === 'hi') ? (
          <p className="alert alert--info explain__legacy" role="status">
            {t('This saved note has no Hindi version yet. Tap “Rewrite note” to generate both languages.')}
          </p>
        ) : null}
        <ExplainVariant variant={explanationVariant(explanation, activeLang)} />
      </>
    );
  }

  return (
    <div className="explain__both">
      <div className="explain__lang-block">
        <ExplainVariant variant={explanationVariant(explanation, activeLang)} showChip />
      </div>
      <div className="explain__lang-block">
        <ExplainVariant variant={explanationVariant(explanation, otherLang)} showChip showTitle />
      </div>
    </div>
  );
}
