import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  FileDown,
  Info,
  Plus,
  Sprout,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useActiveAnalysis } from '../hooks/useActiveAnalysis.js';
import { apiRequest } from '../lib/api.js';
import { CATEGORICAL_OPTIONS, SOIL_TO_TEXTURE, SUPPORTED_LANGUAGES, cropTypeForModel, featureLabel } from '../lib/constants.js';
import {
  formatFeatureValue,
  formatNumber,
  formatPct,
  formatScore,
  healthTone,
  parameterTone,
} from '../lib/format.js';
import { focusFirstError, hasErrors, validateNumber, validateRequired } from '../lib/validation.js';
import { useI18n } from '../i18n/index.jsx';
import { StepRail } from '../components/StepRail.jsx';
import { NumberField, SelectField } from '../components/FormFields.jsx';
import { ProbabilityBars } from '../components/ProbabilityBars.jsx';
import { ArtifactImage } from '../components/Artifacts.jsx';
import { ExplanationPanel } from '../components/ExplanationPanel.jsx';
import { HealthGauge } from '../components/HealthGauge.jsx';
import { ErrorCard, GateCard, LoaderCard } from '../components/PageStates.jsx';

const FERTILIZER_GROUPS = [
  {
    id: 'soil',
    title: 'Soil condition',
    text: 'Texture, pH, moisture, organic carbon and salinity from your field or soil card.',
    fields: [
      {
        key: 'soilType',
        kind: 'select',
        label: 'Soil texture',
        options: CATEGORICAL_OPTIONS.soilType,
      },
      { key: 'soilPh', label: 'Soil pH', unit: '0–14', min: 0, max: 14, placeholder: 'e.g. 6.5' },
      { key: 'moisture', label: 'Soil moisture', unit: '%', min: 0, max: 100, placeholder: 'e.g. 45' },
      { key: 'organicCarbon', label: 'Organic carbon', unit: '%', min: 0, max: 100, placeholder: 'e.g. 0.7' },
      {
        key: 'electricalConductivity',
        label: 'Electrical conductivity',
        unit: 'dS/m',
        min: 0,
        max: 100,
        placeholder: 'e.g. 1.2',
      },
    ],
  },
  {
    id: 'nutrients',
    title: 'Nutrients & weather',
    text: 'Carried over from your crop step when available.',
    fields: [
      { key: 'nitrogen', label: 'Nitrogen', unit: 'kg/ha', min: 0, max: 1000, placeholder: 'e.g. 90' },
      { key: 'phosphorus', label: 'Phosphorus', unit: 'kg/ha', min: 0, max: 1000, placeholder: 'e.g. 42' },
      { key: 'potassium', label: 'Potassium', unit: 'kg/ha', min: 0, max: 1000, placeholder: 'e.g. 43' },
      { key: 'temperature', label: 'Temperature', unit: '°C', min: -20, max: 60, placeholder: 'e.g. 26' },
      { key: 'humidity', label: 'Humidity', unit: '%', min: 0, max: 100, placeholder: 'e.g. 80' },
      { key: 'rainfall', label: 'Rainfall', unit: 'mm', min: 0, max: 10000, placeholder: 'e.g. 200' },
    ],
  },
  {
    id: 'crop',
    title: 'Crop & season',
    text: 'What you are growing and how the field is managed.',
    fields: [
      { key: 'cropType', kind: 'select', label: 'Crop you are growing', options: CATEGORICAL_OPTIONS.cropType },
      { key: 'growthStage', kind: 'select', label: 'Growth stage', options: CATEGORICAL_OPTIONS.growthStage },
      { key: 'season', kind: 'select', label: 'Season', options: CATEGORICAL_OPTIONS.season },
      { key: 'irrigationType', kind: 'select', label: 'Irrigation', options: CATEGORICAL_OPTIONS.irrigationType },
      { key: 'previousCrop', kind: 'select', label: 'Previous crop', options: CATEGORICAL_OPTIONS.previousCrop },
      {
        key: 'region',
        kind: 'select',
        label: 'Region',
        options: CATEGORICAL_OPTIONS.region,
        hint: 'Broad region of India where the field is.',
      },
    ],
  },
  {
    id: 'last',
    title: 'Last season',
    text: 'Approximate figures from the previous harvest on this plot help the model adjust its advice.',
    fields: [
      {
        key: 'fertilizerUsedLastSeason',
        label: 'Fertilizer used last season',
        unit: 'kg/ha',
        min: 0,
        max: 10000,
        placeholder: 'e.g. 120',
      },
      {
        key: 'yieldLastSeason',
        label: 'Yield last season',
        unit: 'q/ha',
        min: 0,
        max: 100000,
        placeholder: 'e.g. 24',
      },
    ],
  },
];

const FERTILIZER_FIELDS = FERTILIZER_GROUPS.flatMap((group) => group.fields);
const FIELD_ORDER = FERTILIZER_FIELDS.map((field) => field.key);
const NUTRIENT_KEYS = ['nitrogen', 'phosphorus', 'potassium', 'temperature', 'humidity', 'rainfall'];

function textOf(value) {
  return value === null || value === undefined ? '' : String(value);
}

function buildFertilizerValues(analysis, farmContext, t) {
  const values = {};
  for (const field of FERTILIZER_FIELDS) values[field.key] = '';

  const soilResult = analysis.soil?.result || null;
  const cropResult = analysis.crop?.result || null;
  const suggestedTexture = SOIL_TO_TEXTURE[soilResult?.soilType] || '';
  const suggestedCropType = cropTypeForModel(cropResult?.recommendedCrop);

  if (analysis.fertilizer?.inputs) {
    for (const field of FERTILIZER_FIELDS) values[field.key] = textOf(analysis.fertilizer.inputs[field.key]);
    return { values, prefilledCount: FERTILIZER_FIELDS.length, fromSavedInputs: false };
  }

  const saved = farmContext?.fertilizerInputs || {};
  const cropInputs = analysis.crop?.inputs || {};

  values.soilType = suggestedTexture || textOf(saved.soilType);
  values.soilPh = textOf(cropInputs.ph ?? saved.soilPh);
  values.moisture = textOf(saved.moisture);
  values.organicCarbon = textOf(saved.organicCarbon);
  values.electricalConductivity = textOf(saved.electricalConductivity);

  for (const key of NUTRIENT_KEYS) values[key] = textOf(cropInputs[key] ?? saved[key]);

  values.cropType = suggestedCropType || textOf(saved.cropType);
  for (const key of ['growthStage', 'season', 'irrigationType', 'previousCrop', 'region']) {
    values[key] = textOf(saved[key]);
  }
  values.fertilizerUsedLastSeason = textOf(saved.fertilizerUsedLastSeason);
  values.yieldLastSeason = textOf(saved.yieldLastSeason);

  const prefilledCount = Object.values(values).filter((value) => value !== '').length;
  return {
    values,
    prefilledCount,
    fromSavedInputs: Object.keys(saved).length > 0,
    hints: {
      soilType: suggestedTexture
        ? t('Suggested from your photo: {soil} is closest to {texture}. Change it if your soil feels different.', {
          soil: t(soilResult.soilType),
          texture: t(suggestedTexture),
        })
        : t('Pick the texture closest to your soil.'),
      cropType: suggestedCropType
        ? t('Filled from your recommended crop, {crop}. Change it if you plan to grow something else.', {
          crop: t(cropResult.recommendedCropLabel),
        })
        : cropResult
          ? t('{crop} is not one of the seven field crops the model knows. Pick the closest crop you plan to grow.', {
            crop: t(cropResult.recommendedCropLabel),
          })
          : t('Pick the crop you plan to grow.'),
    },
  };
}

export function FertilizerPage() {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const analysisId = searchParams.get('a') || undefined;
  const { analysis, loading, error, setAnalysis, reload } = useActiveAnalysis(analysisId);
  const [editing, setEditing] = useState(false);

  return (
    <div className="page">
      <header className="page-head">
        <div className="page-head__text">
          <span className="eyebrow">{t('Step 03 · Fertilizer & deficiency check')}</span>
          <h1 className="page-title">{t('Fertilizer & deficiency check')}</h1>
          <p className="lede">
            {t('Check seven soil health parameters, see which fertilizer fits this field and read what drove the recommendation. Download the report or listen to the summary when you are done.')}
          </p>
        </div>
      </header>

      {loading ? (
        <LoaderCard title={t('Loading your fertilizer step…')} />
      ) : error ? (
        <ErrorCard message={error.message} onRetry={reload}>
          <Link to="/soil" className="btn btn--secondary btn--sm">
            {t('Go to current test')}
          </Link>
        </ErrorCard>
      ) : !analysis || !analysis.progress.crop ? (
        <GateCard
          icon={Sprout}
          eyebrow={analysis?.progress.soil ? t('Step 02 first') : t('Step 01 first')}
          title={analysis?.progress.soil ? t('Match crops before planning nutrition') : t('Start with a soil photo')}
          text={
            analysis?.progress.soil
              ? t('The fertilizer check builds on your recommended crop. Run the crop match for this test, then come back.')
              : t('The fertilizer check belongs to a soil test. Add a soil photo first, then match crops, then plan nutrition.')
          }
          primaryTo={analysis?.progress.soil ? `/crop?a=${analysis.id}` : '/soil?new=1'}
          primaryLabel={analysis?.progress.soil ? t('Go to crop match') : t('Start a soil test')}
          secondaryTo="/history"
          secondaryLabel={t('View history')}
        />
      ) : (
        <div className="stack-24">
          <StepRail analysis={analysis} current="fertilizer" />
          {analysis.fertilizer && !editing ? (
            <>
              <FertilizerResult
                analysis={analysis}
                onEdit={() => setEditing(true)}
                onRegenerated={setAnalysis}
              />
              <div className="page-actions">
                <Link to={`/crop?a=${analysis.id}`} className="btn btn--ghost">
                  <ArrowLeft size={17} aria-hidden="true" />
                  {t('Back to crop match')}
                </Link>
                <Link to="/soil?new=1" className="btn btn--secondary">
                  <Plus size={17} aria-hidden="true" />
                  {t('Start a new test')}
                </Link>
              </div>
            </>
          ) : (
            <FertilizerForm
              key={analysis.id}
              analysis={analysis}
              onSaved={(updated) => {
                setAnalysis(updated);
                setEditing(false);
                window.scrollTo({ top: 0 });
              }}
              onCancel={analysis.fertilizer ? () => setEditing(false) : undefined}
            />
          )}
        </div>
      )}
    </div>
  );
}

function FertilizerForm({ analysis, onSaved, onCancel }) {
  const { user } = useAuth();
  const { t, localize } = useI18n();
  const initial = useMemo(
    () => buildFertilizerValues(analysis, user.farmContext, t),
    [analysis, user.farmContext, t],
  );
  const [values, setValues] = useState(initial.values);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const isUpdate = Boolean(analysis.fertilizer);

  function update(key, value) {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => (previous[key] ? { ...previous, [key]: '' } : previous));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    for (const field of FERTILIZER_FIELDS) {
      if (field.kind === 'select') {
        const message = validateRequired(
          values[field.key],
          t('Choose {field}.', { field: t(field.label).toLowerCase() }),
        );
        if (message) nextErrors[field.key] = message;
      } else {
        const message = validateNumber(values[field.key], {
          label: t(field.label),
          min: field.min,
          max: field.max,
        });
        if (message) nextErrors[field.key] = message;
      }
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
      for (const field of FERTILIZER_FIELDS) {
        payload[field.key] = field.kind === 'select' ? values[field.key] : Number(values[field.key]);
      }
      const data = await apiRequest(`/analyses/${analysis.id}/fertilizer`, { method: 'POST', body: payload });
      onSaved(data.analysis);
    } catch (requestError) {
      if (requestError.fields) setErrors(requestError.fields);
      setFormError(
        localize(requestError.message || 'The fertilizer check could not be completed. Please try again.'),
      );
    } finally {
      setSubmitting(false);
    }
  }

  const hints = initial.hints || {};

  return (
    <form className="card form-card" onSubmit={handleSubmit} noValidate aria-labelledby="fert-form-title">
      <div className="card__head">
        <div className="card__title-group">
          <span className="eyebrow">{t('Fertilizer model inputs')}</span>
          <h2 id="fert-form-title" className="card__title">
            {isUpdate ? t('Update the field details') : t('Complete the field details')}
          </h2>
          <p className="card__sub">
            {t('Nineteen values feed the fertilizer model and the soil health check. They are grouped so you can work through them in a minute.')}
          </p>
        </div>
      </div>

      {formError ? (
        <div className="alert alert--error" role="alert">
          <CircleAlert size={17} aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      {!isUpdate && initial.prefilledCount > 0 ? (
        <div className="alert alert--info">
          <Info size={16} aria-hidden="true" />
          <span>
            {initial.fromSavedInputs
              ? t('{count} of {total} fields are filled from this test and your saved inputs. Check each value and complete the rest.', {
                count: initial.prefilledCount,
                total: FERTILIZER_FIELDS.length,
              })
              : t('{count} of {total} fields are filled from this test. Check each value and complete the rest.', {
                count: initial.prefilledCount,
                total: FERTILIZER_FIELDS.length,
              })}
          </span>
        </div>
      ) : null}

      <div className="form-groups">
        {FERTILIZER_GROUPS.map((group, index) => (
          <div key={group.id} className="form-section" role="group" aria-labelledby={`group-${group.id}`}>
            <h3 className="form-section__legend" id={`group-${group.id}`}>
              <span className="form-section__num mono">{String(index + 1).padStart(2, '0')}</span>
              <span>{t(group.title)}</span>
            </h3>
            <p className="form-section__text small muted">{t(group.text)}</p>
            <div className="form-grid form-grid--3">
              {group.fields.map((field) =>
                field.kind === 'select' ? (
                  <SelectField
                    key={field.key}
                    id={field.key}
                    label={t(field.label)}
                    value={values[field.key]}
                    onChange={(value) => update(field.key, value)}
                    options={field.options}
                    error={errors[field.key] ? localize(errors[field.key]) : ''}
                    hint={hints[field.key] || (field.hint ? t(field.hint) : undefined)}
                    placeholder={t('Select {field}', { field: t(field.label).toLowerCase() })}
                    disabled={submitting}
                  />
                ) : (
                  <NumberField
                    key={field.key}
                    id={field.key}
                    label={t(field.label)}
                    unit={field.unit}
                    value={values[field.key]}
                    onChange={(value) => update(field.key, value)}
                    error={errors[field.key] ? localize(errors[field.key]) : ''}
                    hint={field.hint ? t(field.hint) : undefined}
                    placeholder={t(field.placeholder)}
                    min={field.min}
                    max={field.max}
                    disabled={submitting}
                  />
                ),
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="form-tip">
        <Info size={16} aria-hidden="true" />
        <p>
          {t('All nineteen fields are required by the model. For last season’s figures, a sensible estimate is fine if you do not have exact records.')}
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
              {t('Checking soil & fertilizer…')}
            </>
          ) : (
            <>
              {t('Run fertilizer & deficiency check')}
            </>
          )}
        </button>
      </div>
    </form>
  );
}

function FertilizerResult({ analysis, onEdit, onRegenerated }) {
  const { t, localize } = useI18n();
  const result = analysis.fertilizer.result;
  const health = result.health;
  const soilType = analysis.soil?.result?.soilType;
  const cropName = analysis.crop?.result?.recommendedCropLabel;
  const statusTone = healthTone(health.status);

  return (
    <>
      <section className="card result-card" aria-labelledby="fert-verdict-title">
        <div className="result-card__grid result-card__grid--even">
          <div className="stack-24">
            <div className="stack-8">
              <span className="eyebrow eyebrow--accent">{t('Recommended fertilizer')}</span>
              <h2 className="verdict" id="fert-verdict-title">
                {t(result.fertilizer)}
              </h2>
              <p className="lede">
                {t('The strongest match for {crop}{soil} with your nutrient and field readings. Seven fertilizer options were compared.', {
                  crop: cropName ? t('growing {crop}', { crop: t(cropName) }) : t('your crop'),
                  soil: soilType ? t(' on {soil}', { soil: t(soilType) }) : '',
                })}
              </p>
            </div>

            <div className="stack-12">
              <div className="row row--between">
                <h3 className="subhead">{t('Fertilizer match')}</h3>
                <span className="badge badge--good">
                  {t('{pct} top score', { pct: formatPct(result.confidence) })}
                </span>
              </div>
              <ProbabilityBars
                items={result.topFertilizers.map((item) => ({
                  key: item.fertilizer,
                  label: t(item.fertilizer),
                  value: item.probability,
                }))}
              />
            </div>

            <div className="row">
              <button type="button" className="btn btn--ghost btn--sm" onClick={onEdit}>
                {t('Edit field details')}
              </button>
            </div>
          </div>

          <div className="stack-16">
            <div className="row row--between">
              <span className="eyebrow">{t('What moved the model')}</span>
              <span className="tiny mono muted">SHAP</span>
            </div>
            <div className="shap-box">
              <ArtifactImage
                analysisId={analysis.id}
                kind="shap"
                alt={t('SHAP chart showing which inputs influenced the {fertilizer} recommendation', {
                  fertilizer: t(result.fertilizer),
                })}
                className="shap-box__img"
                fallbackTitle={t('SHAP chart no longer available')}
              />
            </div>
            <p className="small muted">
              {t('Positive values push toward {fertilizer}; negative values pull away. These are the strongest inputs for this field.', {
                fertilizer: t(result.fertilizer),
              })}
            </p>
            <ul className="feature-list">
              {result.topFeatures.slice(0, 6).map((feature) => (
                <li key={feature.feature} className="feature-item">
                  <span className="feature-item__name">{featureLabel(feature.feature)}</span>
                  <span
                    className={`feature-item__value mono ${feature.shapValue >= 0 ? 'is-pos' : 'is-neg'}`}
                  >
                    {formatFeatureValue(feature.shapValue)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="card" aria-labelledby="health-title">
        <div className="card__head">
          <div className="card__title-group">
            <span className="eyebrow">{t('Deficiency check')}</span>
            <h2 id="health-title" className="card__title">
              {t('Soil health check')}
            </h2>
            <p className="card__sub">
              {t('Seven parameters scored from 0 to 100 on Soil Health Card style ranges. Lower scores mark what to fix first.')}
            </p>
          </div>
          <span className={`badge badge--${statusTone}`}>
            {t(health.status)} · {formatScore(health.score)}/100
          </span>
        </div>

        <div className="health-grid">
          <HealthGauge score={health.score} status={health.status} />
          <div className="stack-16">
            {health.deficiencies.length ? (
              <ul className="deficiency-list">
                {health.deficiencies.map((item) => (
                  <li key={item.key} className="deficiency">
                    <CircleAlert size={18} aria-hidden="true" />
                    <div>
                      <strong>
                        {t('{label} is {status}', {
                          label: t(item.label),
                          status: t(item.status).toLowerCase(),
                        })}
                      </strong>
                      <p>{localize(item.advice)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="alert alert--success">
                <CheckCircle2 size={17} aria-hidden="true" />
                <span>
                  {t('No major deficiencies were flagged across the seven parameters. Keep monitoring after each season.')}
                </span>
              </div>
            )}

            <ul className="param-grid">
              {Object.entries(health.parameters).map(([key, parameter]) => {
                const tone = parameterTone(parameter.status, key);
                return (
                  <li key={key} className="param">
                    <div className="param__top">
                      <span className="param__name">{t(parameter.label)}</span>
                      <span className={`badge badge--${tone}`}>{t(parameter.status)}</span>
                    </div>
                    <div className="param__value mono">
                      {formatNumber(parameter.value)}
                      {parameter.unit ? <span className="param__unit">{parameter.unit}</span> : null}
                    </div>
                    <div className="param__track" aria-hidden="true">
                      <span
                        className={`param__fill param__fill--${tone}`}
                        style={{ '--w': `${Math.max(4, parameter.score)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      <ExplanationPanel
        stage="fertilizer"
        analysisId={analysis.id}
        explanation={analysis.fertilizer.explanation}
        onRegenerated={onRegenerated}
      />

      <ReportAndVoice analysis={analysis} />
    </>
  );
}

function ReportAndVoice({ analysis }) {
  const { user } = useAuth();
  const { t, localize } = useI18n();
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState('');
  const [reportNote, setReportNote] = useState('');
  const [language, setLanguage] = useState(user.preferredLanguage || 'en-IN');
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [voice, setVoice] = useState(null);

  async function downloadReport() {
    setReportBusy(true);
    setReportError('');
    setReportNote('');
    try {
      const blob = await apiRequest(`/analyses/${analysis.id}/report`, { method: 'POST', responseType: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cropveda-report-${analysis.id.slice(0, 8)}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setReportNote(
        t('Report downloaded. It includes the Grad-CAM and SHAP charts when they are still in cache.'),
      );
    } catch (requestError) {
      setReportError(
        localize(requestError.message || 'The report could not be generated. Please try again.'),
      );
    } finally {
      setReportBusy(false);
    }
  }

  async function generateVoice() {
    setVoiceBusy(true);
    setVoiceError('');
    try {
      const data = await apiRequest(`/analyses/${analysis.id}/voice`, {
        method: 'POST',
        body: { language },
      });
      setVoice({
        url: `data:${data.mimeType || 'audio/wav'};base64,${data.audio}`,
        language: data.language || language,
        translatedText: data.translatedText || '',
      });
    } catch (requestError) {
      setVoiceError(
        localize(requestError.message || 'The voice summary could not be generated right now. Please try again.'),
      );
    } finally {
      setVoiceBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="take-title">
      <div className="card__head">
        <div className="card__title-group">
          <span className="eyebrow">{t('Take it with you')}</span>
          <h2 id="take-title" className="card__title">
            {t('Report and voice summary')}
          </h2>
          <p className="card__sub">
            {t('Both are built from the results already saved for this test. The report is a PDF; the voice summary reads the key findings aloud.')}
          </p>
        </div>
      </div>

      <div className="take-grid">
        <div className="take-block">
          <span className="take-block__icon" aria-hidden="true">
            <FileDown size={20} />
          </span>
          <h3 className="take-block__title">{t('PDF field report')}</h3>
          <p className="small muted">
            {t('A printable summary with your soil type, top crop, fertilizer match, deficiency check and SHAP features to keep with your field records.')}
          </p>
          {reportError ? (
            <div className="alert alert--error" role="alert">
              <CircleAlert size={16} aria-hidden="true" />
              <span>{reportError}</span>
            </div>
          ) : null}
          {reportNote ? (
            <div className="alert alert--success" role="status">
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>{reportNote}</span>
            </div>
          ) : null}
          <div>
            <button type="button" className="btn" onClick={downloadReport} disabled={reportBusy}>
              {reportBusy ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  {t('Preparing report…')}
                </>
              ) : (
                <>
                  <FileDown size={17} aria-hidden="true" />
                  {t('Download PDF report')}
                </>
              )}
            </button>
          </div>
        </div>

        <div className="take-block">
          <span className="take-block__icon" aria-hidden="true">
            <Volume2 size={20} />
          </span>
          <h3 className="take-block__title">{t('Spoken summary')}</h3>
          <p className="small muted">
            {t('Hear the soil type, recommended crop, fertilizer and health score in your language. Useful when reading a long report is not practical.')}
          </p>
          {voiceError ? (
            <div className="alert alert--error" role="alert">
              <CircleAlert size={16} aria-hidden="true" />
              <span>{voiceError}</span>
            </div>
          ) : null}
          <div className="take-block__controls">
            <div className="field take-block__select">
              <label className="field__label" htmlFor="voice-language">
                <span>{t('Voice language')}</span>
              </label>
              <select
                id="voice-language"
                className="select"
                value={language}
                onChange={(event) => {
                  setLanguage(event.target.value);
                  setVoice(null);
                  setVoiceError('');
                }}
                disabled={voiceBusy}
              >
                {SUPPORTED_LANGUAGES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <button type="button" className="btn btn--secondary" onClick={generateVoice} disabled={voiceBusy}>
              {voiceBusy ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  {t('Recording…')}
                </>
              ) : (
                <>
                  <Volume2 size={17} aria-hidden="true" />
                  {t('Generate voice summary')}
                </>
              )}
            </button>
          </div>
          {voice ? (
            <div className="voice-result">
              <audio className="voice-audio" controls autoPlay src={voice.url}>
                {t('Your browser does not support audio playback.')}
              </audio>
              {voice.translatedText ? (
                <details className="voice-transcript">
                  <summary>{t('Read what the voice says')}</summary>
                  <p className="small muted">{voice.translatedText}</p>
                </details>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
