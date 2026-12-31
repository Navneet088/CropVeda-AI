import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CircleAlert, Info, ScanLine, Sprout } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useActiveAnalysis } from '../hooks/useActiveAnalysis.js';
import { apiRequest } from '../lib/api.js';
import { formatNumber, formatPct } from '../lib/format.js';
import { focusFirstError, hasErrors, validateNumber } from '../lib/validation.js';
import { useI18n } from '../i18n/index.jsx';
import { StepRail } from '../components/StepRail.jsx';
import { NumberField } from '../components/FormFields.jsx';
import { ProbabilityBars } from '../components/ProbabilityBars.jsx';
import { ExplanationPanel } from '../components/ExplanationPanel.jsx';
import { ErrorCard, GateCard, LoaderCard } from '../components/PageStates.jsx';

const CROP_FIELDS = [
  {
    key: 'nitrogen',
    label: 'Nitrogen',
    unit: 'kg/ha',
    min: 0,
    max: 1000,
    placeholder: 'e.g. 90',
    hint: 'Available nitrogen from your soil test card.',
  },
  {
    key: 'phosphorus',
    label: 'Phosphorus',
    unit: 'kg/ha',
    min: 0,
    max: 1000,
    placeholder: 'e.g. 42',
    hint: 'Available phosphorus from your soil test card.',
  },
  {
    key: 'potassium',
    label: 'Potassium',
    unit: 'kg/ha',
    min: 0,
    max: 1000,
    placeholder: 'e.g. 43',
    hint: 'Available potassium from your soil test card.',
  },
  {
    key: 'temperature',
    label: 'Temperature',
    unit: '°C',
    min: -20,
    max: 60,
    placeholder: 'e.g. 26',
    hint: 'Average temperature for the growing season.',
  },
  {
    key: 'humidity',
    label: 'Humidity',
    unit: '%',
    min: 0,
    max: 100,
    placeholder: 'e.g. 80',
    hint: 'Average relative humidity.',
  },
  {
    key: 'ph',
    label: 'Soil pH',
    unit: '0–14',
    min: 0,
    max: 14,
    placeholder: 'e.g. 6.5',
    hint: 'Use the field pH from your soil test card.',
  },
  {
    key: 'rainfall',
    label: 'Rainfall',
    unit: 'mm',
    min: 0,
    max: 10000,
    placeholder: 'e.g. 200',
    hint: 'Expected or average rainfall for the season.',
  },
];

const FIELD_ORDER = CROP_FIELDS.map((field) => field.key);

function cropInitialValues(analysis, farmContext) {
  const fromAnalysis = analysis.crop?.inputs || null;
  const fromContext = farmContext?.cropInputs || null;
  const source = fromAnalysis || fromContext;
  const values = {};
  for (const field of CROP_FIELDS) {
    const value = source?.[field.key];
    values[field.key] = value === null || value === undefined ? '' : String(value);
  }
  return { values, prefilled: !fromAnalysis && Boolean(fromContext) };
}

export function CropPage() {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const analysisId = searchParams.get('a') || undefined;
  const { analysis, loading, error, setAnalysis, reload } = useActiveAnalysis(analysisId);
  const [editing, setEditing] = useState(false);

  return (
    <div className="page">
      <header className="page-head">
        <div className="page-head__text">
          <span className="eyebrow">{t('Step 02 · Crop match')}</span>
          <h1 className="page-title">{t('Crop recommendation')}</h1>
          <p className="lede">
            {t('Add your soil nutrients, pH and weather readings. The crop model ranks 22 crops and keeps the five strongest matches for your field.')}
          </p>
        </div>
      </header>

      {loading ? (
        <LoaderCard title={t('Loading your crop step…')} />
      ) : error ? (
        <ErrorCard message={error.message} onRetry={reload}>
          <Link to="/soil" className="btn btn--secondary btn--sm">
            {t('Go to current test')}
          </Link>
        </ErrorCard>
      ) : !analysis || !analysis.progress.soil ? (
        <GateCard
          icon={ScanLine}
          eyebrow={t('Step 01 first')}
          title={t('Start with a soil photo')}
          text={t('The crop step belongs to a soil test. Add a soil photo first, then come back with your field readings.')}
          primaryTo="/soil?new=1"
          primaryLabel={t('Start a soil test')}
          secondaryTo="/history"
          secondaryLabel={t('View history')}
        />
      ) : (
        <div className="stack-24">
          <StepRail analysis={analysis} current="crop" />
          {analysis.crop && !editing ? (
            <>
              <CropResult
                analysis={analysis}
                onEdit={() => setEditing(true)}
                onRegenerated={setAnalysis}
              />
              <div className="page-actions">
                <Link to={`/soil?a=${analysis.id}`} className="btn btn--ghost">
                  <ArrowLeft size={17} aria-hidden="true" />
                  {t('Back to soil type')}
                </Link>
                <Link to={`/fertilizer?a=${analysis.id}`} className="btn btn--lg">
                  {analysis.progress.fertilizer ? t('Review fertilizer check') : t('Next: Fertilizer & deficiency check')}
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
              </div>
            </>
          ) : (
            <CropForm
              key={analysis.id}
              analysis={analysis}
              onSaved={(updated) => {
                setAnalysis(updated);
                setEditing(false);
                window.scrollTo({ top: 0 });
              }}
              onCancel={analysis.crop ? () => setEditing(false) : undefined}
            />
          )}
        </div>
      )}
    </div>
  );
}

function CropForm({ analysis, onSaved, onCancel }) {
  const { user } = useAuth();
  const { t, localize } = useI18n();
  const initial = cropInitialValues(analysis, user.farmContext);
  const [values, setValues] = useState(initial.values);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const isUpdate = Boolean(analysis.crop);

  function update(key, value) {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => (previous[key] ? { ...previous, [key]: '' } : previous));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    for (const field of CROP_FIELDS) {
      const message = validateNumber(values[field.key], {
        label: t(field.label),
        min: field.min,
        max: field.max,
      });
      if (message) nextErrors[field.key] = message;
    }
    if (hasErrors(nextErrors)) {
      setErrors(nextErrors);
      focusFirstError(FIELD_ORDER);
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      const payload = {};
      for (const field of CROP_FIELDS) payload[field.key] = Number(values[field.key]);
      const data = await apiRequest(`/analyses/${analysis.id}/crop`, { method: 'POST', body: payload });
      onSaved(data.analysis);
    } catch (requestError) {
      if (requestError.fields) setErrors(requestError.fields);
      setFormError(localize(requestError.message || 'The crop match could not be completed. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="card form-card" onSubmit={handleSubmit} noValidate aria-labelledby="crop-form-title">
      <div className="card__head">
        <div className="card__title-group">
          <span className="eyebrow">{t('Crop model inputs')}</span>
          <h2 id="crop-form-title" className="card__title">
            {isUpdate ? t('Update your field readings') : t('Enter your field readings')}
          </h2>
          <p className="card__sub">
            {t('The crop model uses these seven values together with the soil type from your photo. Change a value and run it again whenever your readings change.')}
          </p>
        </div>
      </div>

      {formError ? (
        <div className="alert alert--error" role="alert">
          <CircleAlert size={17} aria-hidden="true" />
          <span>{localize(formError)}</span>
        </div>
      ) : null}

      {initial.prefilled && !isUpdate ? (
        <div className="alert alert--info">
          <Info size={16} aria-hidden="true" />
          <span>{t('We filled in the readings you used last time. Update anything that has changed.')}</span>
        </div>
      ) : null}

      <div className="form-grid form-grid--3 form-sections">
        {CROP_FIELDS.map((field) => (
          <NumberField
            key={field.key}
            id={field.key}
            label={t(field.label)}
            unit={field.unit}
            hint={t(field.hint)}
            value={values[field.key]}
            onChange={(value) => update(field.key, value)}
            error={errors[field.key] ? localize(errors[field.key]) : ''}
            placeholder={t(field.placeholder)}
            min={field.min}
            max={field.max}
            disabled={submitting}
          />
        ))}
      </div>

      <div className="form-tip">
        <Info size={16} aria-hidden="true" />
        <p>
          {t('Use values from a soil test card or a reliable field meter. If you are unsure of a reading, your nearest agriculture office or Krishi Vigyan Kendra can help measure it.')}
        </p>
      </div>

      <div className="form-actions">
        {onCancel ? (
          <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={submitting}>
            {t('Cancel')}
          </button>
        ) : null}
        <button type="submit" className="btn btn--lg" disabled={submitting}>
          {submitting ? (
            <>
              <span className="spinner" aria-hidden="true" />
              {t('Matching crops…')}
            </>
          ) : (
            <>
              <Sprout size={18} aria-hidden="true" />
              {isUpdate ? t('Update crop match') : t('Recommend top 5 crops')}
            </>
          )}
        </button>
      </div>
    </form>
  );
}

function CropResult({ analysis, onEdit, onRegenerated }) {
  const { t } = useI18n();
  const crop = analysis.crop;
  const result = crop.result;
  const soil = analysis.soil?.result;

  return (
    <>
      <section className="card result-card" aria-labelledby="crop-verdict-title">
        <div className="result-card__grid">
          <div className="stack-24">
            <div className="stack-8">
              <span className="eyebrow eyebrow--accent">
                {soil
                  ? t('Top crop match · on {soil}', { soil: t(soil.soilType) })
                  : t('Top crop match')}
              </span>
              <h2 className="verdict" id="crop-verdict-title">
                {t(result.recommendedCropLabel)}
              </h2>
              <p className="lede">
                {t('Scored highest of 22 crops for your N, P, K, pH, temperature, humidity and rainfall readings. The next four options are worth comparing with local advice before you sow.')}
              </p>
            </div>

            <div className="stack-12">
              <div className="row row--between">
                <h3 className="subhead">{t('Top five crops')}</h3>
                <span className="tiny mono muted">{t('model scores')}</span>
              </div>
              <ProbabilityBars
                ranked
                items={result.topCrops.map((item) => ({
                  key: item.crop,
                  label: t(item.label),
                  value: item.probability,
                }))}
              />
              <p className="tiny muted">
                {t('Scores are the model’s relative preference among crops for these readings, not a guaranteed yield.')}
              </p>
            </div>
          </div>

          <aside className="recap" aria-label={t('Readings used for this crop match')}>
            <div className="row row--between">
              <span className="eyebrow">{t('Readings used')}</span>
              <button type="button" className="btn btn--ghost btn--sm" onClick={onEdit}>
                {t('Edit readings')}
              </button>
            </div>
            <dl className="recap__grid">
              {CROP_FIELDS.map((field) => (
                <div key={field.key}>
                  <dt>{t(field.label)}</dt>
                  <dd>
                    <span className="mono">{formatNumber(crop.inputs[field.key])}</span>
                    <span className="recap__unit">{field.unit}</span>
                  </dd>
                </div>
              ))}
            </dl>
            {soil ? (
              <p className="tiny muted recap__note">
                {t('Soil type from your photo: {soil} ({pct} confidence)', { soil: t(soil.soilType), pct: formatPct(soil.confidence) })}
              </p>
            ) : null}
          </aside>
        </div>
      </section>

      <ExplanationPanel
        stage="crop"
        analysisId={analysis.id}
        explanation={crop.explanation}
        onRegenerated={onRegenerated}
      />
    </>
  );
}
