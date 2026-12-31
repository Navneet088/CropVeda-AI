import { useState } from 'react';
import { BookOpen, CircleAlert, Languages, RefreshCw, Sparkles } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';
import { hasHindiTranslation, localizedTitle } from '../lib/explanations.js';
import { useI18n } from '../i18n/index.jsx';
import { ExplainContent, useBilingualMode } from './ExplainContent.jsx';

export function ExplanationPanel({
  stage,
  explanation,
  analysisId,
  onRegenerated,
  onRewrite = null,
  footnote = null,
  eyebrow = 'Field note',
  rewriteLabel = 'Rewrite note',
  busyLabel = 'Rewriting…',
  errorText = 'The note could not be rewritten right now. Please try again.',
}) {
  const { locale, t, localize } = useI18n();
  const [both, setBoth] = useBilingualMode();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!explanation) return null;

  const isAi = explanation.source === 'ai';
  const notConfigured = explanation.source === 'rules' && explanation.fallbackReason === 'not_configured';
  const aiWasBusy = explanation.source === 'rules' && !notConfigured;
  const canPair = hasHindiTranslation(explanation);
  const disclaimer = localize(
    footnote || 'Based only on this test’s values. It is a decision aid, not a laboratory report',
  );
  const title = localizedTitle(explanation, locale);

  async function regenerate() {
    setBusy(true);
    setError('');
    try {
      if (onRewrite) {
        await onRewrite();
      } else {
        const data = await apiRequest(`/analyses/${analysisId}/explanation/${stage}`, { method: 'POST' });
        onRegenerated(data.analysis);
      }
    } catch (requestError) {
      setError(localize(requestError.message || errorText));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card explain" aria-labelledby={`explain-${stage}-title`}>
      <header className="explain__head">
        <div className="card__title-group">
          <span className="eyebrow">
            <BookOpen size={14} aria-hidden="true" />
            {localize(eyebrow)}
          </span>
          <h2 className="explain__title" id={`explain-${stage}-title`}>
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
              onClick={regenerate}
              disabled={busy}
            >
              {busy ? <span className="spinner" aria-hidden="true" /> : <RefreshCw size={15} aria-hidden="true" />}
              {busy ? localize(busyLabel) : localize(rewriteLabel)}
            </button>
          ) : null}
        </div>
      </header>

      <div className="explain__body">
        {error ? (
          <div className="alert alert--error" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            <span>{error}</span>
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
          {disclaimer}
          {explanation.generatedAt ? ` · ${formatDateTime(explanation.generatedAt)}` : ''}.
        </p>
      </div>
    </section>
  );
}
