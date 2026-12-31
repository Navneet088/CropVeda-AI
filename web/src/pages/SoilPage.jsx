import { useCallback, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CircleAlert, Plus, ScanLine } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useActiveAnalysis } from '../hooks/useActiveAnalysis.js';
import { apiRequest } from '../lib/api.js';
import { formatPct } from '../lib/format.js';
import { useI18n } from '../i18n/index.jsx';
import { StepRail } from '../components/StepRail.jsx';
import { UploadPanel } from '../components/UploadPanel.jsx';
import { ProbabilityBars } from '../components/ProbabilityBars.jsx';
import { GradCamViewer } from '../components/Artifacts.jsx';
import { ExplanationPanel } from '../components/ExplanationPanel.jsx';

function UploadingCard() {
  const { t } = useI18n();
  return (
    <section className="card uploading-card" aria-live="polite" aria-busy="true">
      <div className="uploading-card__icon" aria-hidden="true">
        <ScanLine size={26} />
      </div>
      <div className="stack-8">
        <h2 className="card__title">{t('Reading your soil photo…')}</h2>
        <p className="muted">
          {t('Checking the photo, matching the soil type and drafting your field note. The first run can take up to a minute while the model warms up.')}
        </p>
      </div>
      <div className="progress-line" aria-hidden="true" />
    </section>
  );
}

export function SoilPage() {
  const { config } = useAuth();
  const { t, localize } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const analysisId = searchParams.get('a') || undefined;
  const isNew = searchParams.get('new') === '1' && !analysisId;
  const { analysis, loading, error, setAnalysis, reload } = useActiveAnalysis(analysisId);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const handleSelect = useCallback(
    async (file) => {
      setUploadError('');
      setUploading(true);
      try {
        const formData = new FormData();
        formData.append('image', file);
        const data = await apiRequest('/analyses', { method: 'POST', formData });
        setAnalysis(data.analysis);
        navigate(`/soil?a=${data.analysis.id}`, { replace: true });
      } catch (requestError) {
        const detail =
          requestError.fields?.image ||
          requestError.message ||
          'The photo could not be analysed. Please try again.';
        setUploadError(detail);
      } finally {
        setUploading(false);
      }
    },
    [navigate, setAnalysis],
  );

  const soil = analysis?.soil?.result || null;
  const showUpload = isNew || uploading || (!loading && !error && !soil);

  return (
    <div className="page">
      <header className="page-head">
        <div className="page-head__text">
          <span className="eyebrow">{t('Step 01 · Soil health type')}</span>
          <h1 className="page-title">{t('Soil health type')}</h1>
          <p className="lede">
            {t('Add one clear photo of your topsoil. You get the soil type, how sure the model is, a Grad-CAM view of what it looked at and a plain-language note on what that means.')}
          </p>
        </div>
        <div className="page-head__actions">
          {soil && !isNew && !uploading ? (
            <Link to="/soil?new=1" className="btn btn--secondary">
              <Plus size={17} aria-hidden="true" />
              {t('Start a new test')}
            </Link>
          ) : null}
          {isNew && analysis ? (
            <Link to={`/soil?a=${analysis.id}`} className="btn btn--ghost">
              {t('Back to current test')}
            </Link>
          ) : null}
        </div>
      </header>

      <StepRail analysis={analysis} current="soil" />

      {showUpload ? (
        uploading ? (
          <UploadingCard />
        ) : (
          <UploadPanel
            onSelect={handleSelect}
            onCancel={isNew && analysis ? () => navigate(`/soil?a=${analysis.id}`) : undefined}
            submitting={uploading}
            error={uploadError}
            maxBytes={config.maxUploadBytes}
          />
        )
      ) : loading ? (
        <div className="card">
          <div className="loading-block" role="status" aria-live="polite">
            <span className="spinner spinner--lg" aria-hidden="true" />
            <div>
              <strong>{t('Loading your soil test…')}</strong>
              <p className="small">{t('Fetching the saved result.')}</p>
            </div>
          </div>
        </div>
      ) : error ? (
        <div className="card">
          <div className="alert alert--error" role="alert">
            <CircleAlert size={17} aria-hidden="true" />
            <span className="grow">{localize(error.message)}</span>
            <button type="button" className="btn btn--secondary btn--sm" onClick={reload}>
              {t('Try again')}
            </button>
          </div>
          <div className="row" style={{ marginTop: 16 }}>
            <Link to="/soil?new=1" className="btn">
              <Plus size={17} aria-hidden="true" />
              {t('Start a new test')}
            </Link>
            <Link to="/history" className="btn btn--ghost">
              {t('View history')}
            </Link>
          </div>
        </div>
      ) : (
        <div className="stack-24">
          <section className="card result-card" aria-labelledby="soil-verdict-title">
            <div className="result-card__grid">
              <div className="stack-24">
                <div className="stack-8">
                  <span className="eyebrow eyebrow--accent">{t('Predicted soil type')}</span>
                  <h2 className="verdict" id="soil-verdict-title">
                    {t(soil.soilType)}
                  </h2>
                  <p className="lede">
                    {t('The image model read this photo as {soil}. Treat it as a visual guide, then pair it with your field readings in the next step.', { soil: t(soil.soilType) })}
                  </p>
                </div>

                <div className="confidence">
                  <div className="row row--between">
                    <span className="small muted">{t('Model confidence')}</span>
                    <span className="mono confidence__value">{formatPct(soil.confidence)}</span>
                  </div>
                  <div className="confidence__track" aria-hidden="true">
                    <span style={{ width: `${Math.max(2, Math.min(100, soil.confidence * 100))}%` }} />
                  </div>
                  <p className="tiny muted">
                    {t('How sure the model is about the top class. A lower value means the runner-up classes are worth a closer look.')}
                  </p>
                </div>

                <div className="stack-12">
                  <h3 className="subhead">{t('All five soil classes')}</h3>
                  <ProbabilityBars
                    items={soil.probabilities.map((item) => ({
                      key: item.soilType,
                      label: t(item.soilType),
                      value: item.probability,
                    }))}
                  />
                </div>
              </div>

              <div className="stack-12">
                <div className="row row--between">
                  <span className="eyebrow">{t('Where the model looked')}</span>
                  <span className="tiny mono muted">{t('Grad-CAM')}</span>
                </div>
                <GradCamViewer analysisId={analysis.id} available={Boolean(analysis.soil.artifacts.gradcam)} />
              </div>
            </div>
          </section>

          <ExplanationPanel
            stage="soil"
            analysisId={analysis.id}
            explanation={analysis.soil.explanation}
            onRegenerated={setAnalysis}
          />

          <div className="page-actions">
            <Link to="/soil?new=1" className="btn btn--ghost">
              <Plus size={17} aria-hidden="true" />
              {t('Start a new test')}
            </Link>
            <Link to={`/crop?a=${analysis.id}`} className="btn btn--lg">
              {analysis.progress.crop ? t('Review crop match') : t('Next: Match crops')}
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
