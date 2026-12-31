import { Link } from 'react-router-dom';
import { ArrowRight, CircleAlert } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

export function LoaderCard({ title = null, text = null }) {
  const { localize } = useI18n();
  return (
    <div className="card">
      <div className="loading-block" role="status" aria-live="polite">
        <span className="spinner spinner--lg" aria-hidden="true" />
        <div>
          <strong>{localize(title || 'Loading…')}</strong>
          <p className="small">{localize(text || 'Fetching the saved result.')}</p>
        </div>
      </div>
    </div>
  );
}

export function ErrorCard({ message, onRetry, children }) {
  const { t, localize } = useI18n();
  return (
    <div className="card">
      <div className="alert alert--error" role="alert">
        <CircleAlert size={17} aria-hidden="true" />
        <span className="grow">{localize(message)}</span>
        {onRetry ? (
          <button type="button" className="btn btn--secondary btn--sm" onClick={onRetry}>
            {t('Try again')}
          </button>
        ) : null}
      </div>
      {children ? <div className="row" style={{ marginTop: 16 }}>{children}</div> : null}
    </div>
  );
}

export function GateCard({ icon: Icon, eyebrow, title, text, primaryTo, primaryLabel, secondaryTo, secondaryLabel }) {
  return (
    <section className="card gate-card">
      <span className="gate-card__icon" aria-hidden="true">
        <Icon size={26} />
      </span>
      <div className="stack-8">
        {eyebrow ? <span className="eyebrow eyebrow--accent">{eyebrow}</span> : null}
        <h2 className="card__title">{title}</h2>
        <p className="muted">{text}</p>
      </div>
      <div className="row">
        {primaryTo ? (
          <Link to={primaryTo} className="btn btn--lg">
            {primaryLabel}
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        ) : null}
        {secondaryTo ? (
          <Link to={secondaryTo} className="btn btn--ghost">
            {secondaryLabel}
          </Link>
        ) : null}
      </div>
    </section>
  );
}
