import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, CircleAlert, Leaf, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { formatDateTime, formatPct, formatScore, healthTone } from '../lib/format.js';
import { useI18n } from '../i18n/index.jsx';
import { ConfirmAction } from '../components/ConfirmAction.jsx';
import { ErrorCard, GateCard, LoaderCard } from '../components/PageStates.jsx';

const PAGE_SIZE = 8;

export function HistoryPage() {
  const { t, localize } = useI18n();
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ loading: true, error: null, items: [], total: 0, totalPages: 0 });
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ ...previous, loading: true, error: null }));
    apiRequest(`/analyses?page=${page}&limit=${PAGE_SIZE}`, { signal: controller.signal })
      .then((data) => {
        setState({
          loading: false,
          error: null,
          items: data.items || [],
          total: data.total || 0,
          totalPages: data.totalPages || 0,
        });
      })
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setState((previous) => ({ ...previous, loading: false, error }));
      });
    return () => controller.abort();
  }, [page, reloadKey]);

  const handleDelete = useCallback(
    async (id) => {
      setDeletingId(id);
      setNotice('');
      setActionError('');
      try {
        await apiRequest(`/analyses/${id}`, { method: 'DELETE' });
        setNotice(t('Test deleted. Its saved scores and notes have been removed.'));
        if (state.items.length === 1 && page > 1) {
          setPage(page - 1);
        } else {
          setReloadKey((key) => key + 1);
        }
      } catch (error) {
        setActionError(localize(error.message || 'The test could not be deleted. Please try again.'));
      } finally {
        setDeletingId(null);
      }
    },
    [page, state.items.length, localize, t],
  );

  const start = state.total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const end = state.total === 0 ? 0 : start + state.items.length - 1;

  return (
    <div className="page page--narrow">
      <header className="page-head">
        <div className="page-head__text">
          <span className="eyebrow">{t('Saved tests')}</span>
          <h1 className="page-title">{t('History')}</h1>
          <p className="lede">
            {t('Every soil test you run is saved here with its soil type, crop match, fertilizer plan and health score. Photos and charts are kept separately and clear on their own.')}
          </p>
        </div>
        <div className="page-head__actions">
          <Link to="/plant-disease" className="btn btn--secondary">
            <Leaf size={17} aria-hidden="true" />
            {t('Leaf scans')}
          </Link>
          <Link to="/soil?new=1" className="btn">
            <Plus size={17} aria-hidden="true" />
            {t('New soil test')}
          </Link>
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

      {state.loading ? (
        <LoaderCard title={t('Loading your saved tests…')} />
      ) : state.error ? (
        <ErrorCard message={state.error.message} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : state.total === 0 ? (
        <GateCard
          icon={Plus}
          eyebrow={t('Nothing saved yet')}
          title={t('Your first soil test will appear here')}
          text={t('Add one soil photo to start. Once you finish the crop and fertilizer steps, the whole record is kept here for later.')}
          primaryTo="/soil?new=1"
          primaryLabel={t('Start a soil test')}
        />
      ) : (
        <div className="stack-16">
          <div className="row row--between">
            <p className="small muted mono">
              {state.total === 1
                ? t('Showing {start}–{end} of {total} test', { start, end, total: state.total })
                : t('Showing {start}–{end} of {total} tests', { start, end, total: state.total })}
            </p>
          </div>

          <div className="hist-list">
            {state.items.map((item) => (
              <article key={item.id} className="hist-item">
                <div className="hist-item__main">
                  <div className="hist-item__title-row">
                    <h2 className="hist-item__title">{item.soilType ? t(item.soilType) : t('Soil test')}</h2>
                    {item.status === 'complete' ? (
                      <span className="badge badge--good">{t('Complete')}</span>
                    ) : (
                      <span className="badge badge--warn">{t('Draft')}</span>
                    )}
                  </div>
                  <p className="small muted hist-item__meta">
                    {formatDateTime(item.createdAt)}
                    {item.soilConfidence !== null && item.soilConfidence !== undefined
                      ? ` · ${t('{pct} confidence', { pct: formatPct(item.soilConfidence) })}`
                      : ''}
                  </p>
                </div>

                <dl className="hist-item__facts">
                  <div>
                    <dt className="eyebrow">{t('Crop')}</dt>
                    <dd>{item.recommendedCropLabel ? t(item.recommendedCropLabel) : <span className="muted">{t('Not yet')}</span>}</dd>
                  </div>
                  <div>
                    <dt className="eyebrow">{t('Fertilizer')}</dt>
                    <dd>{item.recommendedFertilizer ? t(item.recommendedFertilizer) : <span className="muted">{t('Not yet')}</span>}</dd>
                  </div>
                  <div>
                    <dt className="eyebrow">{t('Health')}</dt>
                    <dd>
                      {item.healthScore !== null && item.healthScore !== undefined ? (
                        <span className={`badge badge--${healthTone(item.healthStatus)}`}>
                          {formatScore(item.healthScore)} · {t(item.healthStatus || '')}
                        </span>
                      ) : (
                        <span className="muted">{t('Not yet')}</span>
                      )}
                    </dd>
                  </div>
                </dl>

                <div className="hist-item__actions">
                  <Link to={`/soil?a=${item.id}`} className="btn btn--secondary btn--sm">
                    {t('Open')}
                  </Link>
                  <ConfirmAction
                    label={t('Delete')}
                    confirmLabel={t('Confirm delete')}
                    icon={Trash2}
                    onConfirm={() => handleDelete(item.id)}
                    busy={deletingId === item.id}
                  />
                </div>
              </article>
            ))}
          </div>

          {state.totalPages > 1 ? (
            <nav className="pager" aria-label={t('History pages')}>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={page <= 1}
              >
                <ChevronLeft size={16} aria-hidden="true" />
                {t('Previous')}
              </button>
              <span className="pager__label small mono">
                {t('Page {page} of {totalPages}', { page, totalPages: state.totalPages })}
              </span>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setPage((current) => Math.min(state.totalPages, current + 1))}
                disabled={page >= state.totalPages}
              >
                {t('Next')}
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </nav>
          ) : null}
        </div>
      )}
    </div>
  );
}
