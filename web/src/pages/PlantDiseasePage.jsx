import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  CircleAlert,
  Clock3,
  ImageOff,
  Leaf,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest, plantPhotoUrl } from '../lib/api.js';
import { formatDateTime, formatPct } from '../lib/format.js';
import { useI18n } from '../i18n/index.jsx';
import { UploadPanel } from '../components/UploadPanel.jsx';
import { ProbabilityBars } from '../components/ProbabilityBars.jsx';
import { ExplanationPanel } from '../components/ExplanationPanel.jsx';
import { ConfirmAction } from '../components/ConfirmAction.jsx';
import { ErrorCard, LoaderCard } from '../components/PageStates.jsx';

const RECENT_LIMIT = 6;

const PLANT_UPLOAD_COPY = {
  title: 'Add a clear photo of one leaf',
  text: 'A close-up of a single leaf in even daylight works best — fill the frame with the leaf, show any spots or discoloration clearly, and keep the background plain.',
  cameraTitle: 'Take a leaf photo',
  cameraHint: 'Hold the camera close to one leaf in even daylight. Keep the leaf flat, focused and the frame steady.',
  filenamePrefix: 'leaf',
  footnote:
    'Leaf photos are used only for this scan and kept in a temporary cache that clears itself. Results and AI crop guides are saved; photos are never saved to your account.',
};

const PLANT_EXPLAIN_FOOTNOTE =
  'Generated from this leaf result and the bundled crop guide. It is a decision aid, not a confirmed diagnosis or prescription — always follow the product label and confirm with a local agriculture officer';

function remainingText(seconds, t) {
  if (!Number.isFinite(seconds) || seconds <= 0) return t('{seconds} sec', { seconds: 0 });
  if (seconds >= 120) return t('{minutes} min', { minutes: Math.ceil(seconds / 60) });
  if (seconds >= 60) return t('{minutes} min', { minutes: 1 });
  return t('{seconds} sec', { seconds: Math.round(seconds) });
}

function useRemainingSeconds(expiresAt, active) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active || !expiresAt) return undefined;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [active, expiresAt]);

  if (!expiresAt) return 0;
  const target = new Date(expiresAt).getTime();
  if (Number.isNaN(target)) return 0;
  return Math.max(0, Math.ceil((target - now) / 1000));
}

function PlantUploadingCard() {
  const { t } = useI18n();
  return (
    <section className="card uploading-card" aria-live="polite" aria-busy="true">
      <div className="uploading-card__icon" aria-hidden="true">
        <Leaf size={26} />
      </div>
      <div className="stack-8">
        <h2 className="card__title">{t('Reading the leaf photo…')}</h2>
        <p className="muted">
          {t('Checking the photo, matching it against 76 crop-disease classes and writing your AI crop care guide with likely harm, remedies and medicine options. The first leaf scan can take up to a minute while the model warms up.')}
        </p>
      </div>
      <div className="progress-line" aria-hidden="true" />
    </section>
  );
}

function LeafPhoto({ scan }) {
  const { t } = useI18n();
  const [broken, setBroken] = useState(false);
  const remaining = useRemainingSeconds(scan.photo?.expiresAt, Boolean(scan.photo?.available));

  useEffect(() => {
    setBroken(false);
  }, [scan.id]);

  const available = Boolean(scan.photo?.available) && !broken && remaining > 0;
  const altText = scan.healthy
    ? t('{crop} leaf checked for disease as scanned by CropVeda AI', { crop: t(scan.crop) })
    : t('{crop} leaf showing {condition} as scanned by CropVeda AI', {
      crop: t(scan.crop),
      condition: t(scan.condition),
    });

  return (
    <div className="stack-12">
      <div className="row row--between">
        <span className="eyebrow">{t('Leaf photo you scanned')}</span>
        <span className="badge badge--muted">
          <Clock3 size={13} aria-hidden="true" />
          {t('Temporary')}
        </span>
      </div>
      <div className="leaf-photo">
        {available ? (
          <img src={plantPhotoUrl(scan.id)} alt={altText} onError={() => setBroken(true)} />
        ) : (
          <div className="leaf-photo__empty" role="note">
            <ImageOff size={26} aria-hidden="true" />
            <strong>{t('Photo cleared from the temporary cache')}</strong>
            <p className="small muted">
              {t('Leaf photos are never saved to your account. The result, bundled guide and AI crop guide are still here.')}
            </p>
          </div>
        )}
      </div>
      {available ? (
        <p className="tiny muted leaf-photo__note">
          {t('Kept in a temporary cache for about {time} more, then removed automatically. The saved result, bundled guide and AI crop guide stay with your account.', {
            time: remainingText(remaining, t),
          })}
        </p>
      ) : (
        <p className="tiny muted leaf-photo__note">
          {t('Scan the leaf again at any time to get a fresh photo and result.')}
        </p>
      )}
    </div>
  );
}

function GuideCard({ scan }) {
  const { locale, t } = useI18n();
  const guide = scan.guide;
  if (!guide) return null;
  return (
    <section className="card plant-guide" aria-labelledby="plant-guide-title">
      <div className="card__head">
        <div className="card__title-group">
          <span className="eyebrow eyebrow--accent">{t('Bundled crop guide')}</span>
          <h2 id="plant-guide-title" className="card__title">
            {scan.healthy
              ? t('Keeping {crop} leaves healthy', { crop: t(scan.crop) })
              : t('{condition} on {crop}', { condition: t(scan.condition), crop: t(scan.crop) })}
          </h2>
        </div>
        <span className="badge badge--neutral">{t(guide.conditionType)}</span>
      </div>

      {locale === 'hi' ? (
        <p className="tiny muted plant-guide__lang-note">
          {t('This general guide comes from the bundled crop knowledge base and is shown in English. The AI crop care guide below is available in both Hindi and English.')}
        </p>
      ) : null}

      <p className="plant-guide__summary">{guide.summary}</p>

      <div className="guide-grid">
        <div className="guide-col">
          <h3 className="subhead">{t('What to look for')}</h3>
          <ul className="guide-list">
            {guide.symptoms.map((symptom, index) => (
              <li key={index}>
                <span className="guide-list__dot" aria-hidden="true" />
                <span>{symptom}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="guide-col">
          <h3 className="subhead">{t('How it spreads')}</h3>
          <p className="small muted plant-guide__text">{guide.spread}</p>
        </div>
      </div>

      <div className="guide-steps">
        <h3 className="subhead">{t('What to do next')}</h3>
        <ol className="guide-steps__list">
          {guide.management.map((step, index) => (
            <li key={index}>
              <span className="mono guide-steps__num" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </div>

      <p className="how-note tiny muted">
        <ShieldCheck size={15} aria-hidden="true" />
        {t('General advice from the bundled crop knowledge base, not a pesticide prescription. Confirm treatment, product choice and dose with your local agriculture officer.')}
      </p>
    </section>
  );
}

function RecentScans({ state, onRetry, onDelete, deletingId, activeId }) {
  const { t, localize } = useI18n();
  return (
    <section className="card plant-recent" aria-labelledby="plant-recent-title">
      <div className="card__head">
        <div className="card__title-group">
          <span className="eyebrow">{t('Saved leaf scans')}</span>
          <h2 id="plant-recent-title" className="card__title">
            {t('Recent scans')}
          </h2>
        </div>
      </div>

      {state.loading && !state.items.length ? (
        <div className="loading-block" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <div>
            <strong>{t('Loading recent scans…')}</strong>
          </div>
        </div>
      ) : state.error && !state.items.length ? (
        <div className="alert alert--error" role="alert">
          <CircleAlert size={17} aria-hidden="true" />
          <span className="grow">{localize(state.error.message)}</span>
          <button type="button" className="btn btn--secondary btn--sm" onClick={onRetry}>
            {t('Try again')}
          </button>
        </div>
      ) : !state.items.length ? (
        <p className="small muted">
          {t('Scans you run will appear here with the crop, condition and confidence, ready to reopen. Leaf photos stay in the temporary cache and are never saved to your account.')}
        </p>
      ) : (
        <ul className="scan-list">
          {state.items.map((item) => (
            <li key={item.id} className={`scan-item${activeId === item.id ? ' is-active' : ''}`}>
              <div className="scan-item__top">
                <span className="scan-item__title">
                  {t(item.crop)}
                  <span className="scan-item__condition">
                    {item.healthy ? t('Healthy leaf') : t(item.condition)}
                  </span>
                </span>
                {item.healthy ? (
                  <span className="badge badge--good">{t('Healthy')}</span>
                ) : (
                  <span className="badge badge--bad">{t('Check')}</span>
                )}
              </div>
              <p className="scan-item__meta small muted mono">
                <span>{t('{pct} confidence', { pct: formatPct(item.confidence) })}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDateTime(item.createdAt)}</span>
              </p>
              <div className="scan-item__actions">
                <Link to={`/plant-disease?s=${item.id}`} className="btn btn--secondary btn--sm">
                  {t('Open')}
                </Link>
                <ConfirmAction
                  label={t('Delete')}
                  confirmLabel={t('Confirm delete')}
                  icon={Trash2}
                  onConfirm={() => onDelete(item.id)}
                  busy={deletingId === item.id}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PlantDiseasePage() {
  const { config } = useAuth();
  const { t, localize } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const scanId = searchParams.get('s') || null;

  const [scanState, setScanState] = useState({ loading: false, error: null, scan: null });
  const [recentState, setRecentState] = useState({ loading: true, error: null, items: [] });
  const [reloadKey, setReloadKey] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    if (!scanId) {
      setScanState({ loading: false, error: null, scan: null });
      return undefined;
    }
    const controller = new AbortController();
    setScanState((previous) => ({
      loading: previous.scan?.id !== scanId,
      error: null,
      scan: previous.scan?.id === scanId ? previous.scan : null,
    }));
    apiRequest(`/plant-disease/scans/${scanId}`, { signal: controller.signal })
      .then((data) => {
        setScanState({ loading: false, error: null, scan: data.scan });
      })
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setScanState({ loading: false, error, scan: null });
      });
    return () => controller.abort();
  }, [scanId, reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    setRecentState((previous) => ({ ...previous, loading: true, error: null }));
    apiRequest(`/plant-disease/scans?page=1&limit=${RECENT_LIMIT}`, { signal: controller.signal })
      .then((data) => {
        setRecentState({ loading: false, error: null, items: data.items || [] });
      })
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setRecentState((previous) => ({ ...previous, loading: false, error }));
      });
    return () => controller.abort();
  }, [reloadKey]);

  const handleSelect = useCallback(
    async (file) => {
      setUploadError('');
      setActionError('');
      setNotice('');
      setUploading(true);
      try {
        const formData = new FormData();
        formData.append('image', file);
        const data = await apiRequest('/plant-disease', { method: 'POST', formData });
        setScanState({ loading: false, error: null, scan: data.scan });
        navigate(`/plant-disease?s=${data.scan.id}`, { replace: true });
        setReloadKey((key) => key + 1);
      } catch (requestError) {
        const detail =
          requestError.fields?.image ||
          requestError.message ||
          'The leaf photo could not be scanned. Please try again.';
        setUploadError(detail);
      } finally {
        setUploading(false);
      }
    },
    [navigate],
  );

  const handleDelete = useCallback(
    async (id) => {
      setDeletingId(id);
      setActionError('');
      setNotice('');
      try {
        await apiRequest(`/plant-disease/scans/${id}`, { method: 'DELETE' });
        setNotice(
          t('Leaf scan deleted. Its saved result, AI crop guide and cached photo have been removed.'),
        );
        if (scanId === id) {
          navigate('/plant-disease', { replace: true });
        }
        setReloadKey((key) => key + 1);
      } catch (error) {
        setActionError(localize(error.message || 'The scan could not be deleted. Please try again.'));
      } finally {
        setDeletingId(null);
      }
    },
    [navigate, scanId, t, localize],
  );

  const handleRewrite = useCallback(async () => {
    const data = await apiRequest(`/plant-disease/scans/${scanId}/explanation`, { method: 'POST' });
    setScanState({ loading: false, error: null, scan: data.scan });
  }, [scanId]);

  const scan = scanState.scan;
  const viewingScan = Boolean(scanId);

  return (
    <div className="page">
      <header className="page-head">
        <div className="page-head__text">
          <span className="eyebrow">{t('Plant health · Leaf scan')}</span>
          <h1 className="page-title">{t('Plant disease detection')}</h1>
          <p className="lede">
            {t('Take a photo of one leaf or upload one from your phone. CropVeda AI names the crop and the likely disease, shows the top five matches, checks whether the leaf looks healthy and automatically writes an AI crop care guide: the harm if ignored, immediate remedies, medicine options and how to use them safely.')}
          </p>
        </div>
        <div className="page-head__actions">
          {viewingScan ? (
            <Link to="/plant-disease" className="btn btn--secondary">
              <Plus size={17} aria-hidden="true" />
              {t('New leaf scan')}
            </Link>
          ) : null}
        </div>
      </header>

      {actionError ? (
        <div className="alert alert--error history-alert" role="alert">
          <CircleAlert size={17} aria-hidden="true" />
          <span>{localize(actionError)}</span>
        </div>
      ) : null}
      {notice ? (
        <div className="alert alert--success history-alert" role="status">
          <span>{localize(notice)}</span>
        </div>
      ) : null}

      {!viewingScan ? (
        <div className="plant-layout">
          <div className="stack-16">
            {uploading ? (
              <PlantUploadingCard />
            ) : (
              <UploadPanel
                onSelect={handleSelect}
                submitting={uploading}
                error={uploadError}
                maxBytes={config.maxUploadBytes}
                {...PLANT_UPLOAD_COPY}
              />
            )}
            <p className="tiny muted plant-crops">
              {t('Covers 76 classes across 18 crops: apple, bell pepper, blueberry, cherry, cotton, grape, maize, orange, peach, potato, raspberry, rice, soybean, squash, strawberry, sugarcane, tomato and wheat. Use one well-lit leaf per photo.')}
            </p>
          </div>

          <RecentScans
            state={recentState}
            onRetry={() => setReloadKey((key) => key + 1)}
            onDelete={handleDelete}
            deletingId={deletingId}
            activeId={null}
          />
        </div>
      ) : scanState.loading && !scan ? (
        <LoaderCard
          title={t('Loading your leaf scan…')}
          text={t('Fetching the saved result, bundled guide and AI crop guide.')}
        />
      ) : scanState.error ? (
        <ErrorCard message={scanState.error.message} onRetry={() => setReloadKey((key) => key + 1)}>
          <Link to="/plant-disease" className="btn">
            <Plus size={17} aria-hidden="true" />
            {t('Scan a leaf')}
          </Link>
        </ErrorCard>
      ) : scan ? (
        <div className="stack-24">
          <section className="card result-card" aria-labelledby="plant-verdict-title">
            <div className="result-card__grid">
              <div className="stack-24">
                <div className="stack-8">
                  <div className="row row--between plant-verdict__top">
                    <span className="eyebrow eyebrow--accent">
                      {t('{crop} · leaf scan', { crop: t(scan.crop) })}
                    </span>
                    {scan.healthy ? (
                      <span className="badge badge--good">
                        <CheckCircle2 size={13} aria-hidden="true" />
                        {t('Healthy leaf')}
                      </span>
                    ) : (
                      <span className="badge badge--bad">
                        <ShieldAlert size={13} aria-hidden="true" />
                        {t('Problem detected')}
                      </span>
                    )}
                  </div>
                  <h2 className="verdict" id="plant-verdict-title">
                    {scan.healthy ? t('Healthy leaf') : t(scan.condition)}
                  </h2>
                  <p className="lede">
                    {scan.healthy
                      ? t('The leaf photo model reads this {crop} leaf as healthy. Keep scouting the crop regularly, especially after rain or irrigation.', {
                        crop: t(scan.crop),
                      })
                      : t('The leaf photo model identifies {condition} on {crop}. Use the bundled guide and AI crop guide below, and confirm any treatment with your local agriculture officer.', {
                        condition: t(scan.condition),
                        crop: t(scan.crop),
                      })}
                  </p>
                </div>

                <div className="confidence">
                  <div className="row row--between">
                    <span className="small muted">{t('Model confidence')}</span>
                    <span className="mono confidence__value">{formatPct(scan.confidence)}</span>
                  </div>
                  <div className="confidence__track" aria-hidden="true">
                    <span style={{ width: `${Math.max(2, Math.min(100, scan.confidence * 100))}%` }} />
                  </div>
                  <p className="tiny muted">
                    {t('How sure the model is about the top match. A lower value means the runner-up matches deserve a closer look against the leaf in front of you.')}
                  </p>
                </div>

                <div className="stack-12">
                  <div className="row row--between">
                    <h3 className="subhead">{t('Top five matches')}</h3>
                    <span className="tiny mono muted">{t('76 classes · 18 crops')}</span>
                  </div>
                  <ProbabilityBars
                    items={scan.predictions.map((item) => ({
                      key: item.label,
                      label: t('{crop} · {condition}', {
                        crop: t(item.crop),
                        condition: item.healthy ? t('Healthy') : t(item.condition),
                      }),
                      value: item.probability,
                    }))}
                  />
                </div>
              </div>

              <LeafPhoto scan={scan} />
            </div>
          </section>

          <GuideCard scan={scan} />

          <ExplanationPanel
            stage="plant_disease"
            analysisId={scan.id}
            explanation={scan.explanation}
            onRewrite={handleRewrite}
            footnote={PLANT_EXPLAIN_FOOTNOTE}
            eyebrow="AI crop care guide"
            rewriteLabel="Regenerate guide"
            busyLabel="Writing guide…"
            errorText="The guide could not be regenerated right now. Please try again."
          />

          <div className="page-actions">
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/plant-disease')}>
              <Plus size={17} aria-hidden="true" />
              {t('Scan another leaf')}
            </button>
            <ConfirmAction
              label={t('Delete scan')}
              confirmLabel={t('Confirm delete')}
              icon={Trash2}
              onConfirm={() => handleDelete(scan.id)}
              busy={deletingId === scan.id}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
