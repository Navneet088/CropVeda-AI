import { Link } from 'react-router-dom';
import { ArrowRight, Compass } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

export function NotFoundPage() {
  const { t } = useI18n();
  return (
    <div className="page">
      <section className="card not-found">
        <span className="eyebrow eyebrow--accent">{t('Off the field map')}</span>
        <p className="not-found__code" aria-hidden="true">
          404
        </p>
        <h1 className="page-title">{t('This page is not on the field map')}</h1>
        <p className="lede">
          {t('The link may be old, or the page may have moved. Head back to your field desk to start a soil test or pick up a saved one.')}
        </p>
        <Link to="/" className="btn btn--lg">
          {t('Back to overview')}
          <ArrowRight size={18} aria-hidden="true" />
        </Link>
        <p className="tiny muted row" style={{ justifyContent: 'center' }}>
          <Compass size={15} aria-hidden="true" />
          {t('If you followed a link from inside CropVeda AI, please tell us what you were opening.')}
        </p>
      </section>
    </div>
  );
}
