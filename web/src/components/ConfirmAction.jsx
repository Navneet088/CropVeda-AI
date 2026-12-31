import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/index.jsx';

export function ConfirmAction({
  label,
  confirmLabel = null,
  icon: Icon,
  onConfirm,
  busy = false,
  className = 'btn btn--danger btn--sm',
  confirmClassName = 'btn btn--danger-solid btn--sm',
}) {
  const { t, localize } = useI18n();
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return undefined;
    const timer = window.setTimeout(() => setArmed(false), 6000);
    return () => window.clearTimeout(timer);
  }, [armed]);

  if (!armed) {
    return (
      <button type="button" className={className} onClick={() => setArmed(true)} disabled={busy}>
        {Icon ? <Icon size={15} aria-hidden="true" /> : null}
        {localize(label)}
      </button>
    );
  }

  return (
    <span className="confirm-inline">
      <button type="button" className={confirmClassName} onClick={onConfirm} disabled={busy}>
        {busy ? <span className="spinner" aria-hidden="true" /> : null}
        {busy ? t('Working…') : localize(confirmLabel || 'Confirm')}
      </button>
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setArmed(false)} disabled={busy}>
        {t('Cancel')}
      </button>
    </span>
  );
}
