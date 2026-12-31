import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

const STEPS = [
  { key: 'soil', num: '01', label: 'Step one', title: 'Soil photo', to: '/soil' },
  { key: 'crop', num: '02', label: 'Step two', title: 'Crop match', to: '/crop' },
  { key: 'fertilizer', num: '03', label: 'Step three', title: 'Fertilizer & deficiency', to: '/fertilizer' },
];

export function StepRail({ analysis, current }) {
  const { t } = useI18n();
  const id = analysis?.id;
  const progress = analysis?.progress || { soil: false, crop: false, fertilizer: false };

  return (
    <nav className="step-rail" aria-label={t('Test steps')}>
      {STEPS.map((step) => {
        const done = Boolean(progress[step.key]);
        const enabled = step.key === 'soil' ? true : step.key === 'crop' ? progress.soil : progress.crop;
        const isCurrent = step.key === current;
        const stateClass = isCurrent ? ' is-current' : done ? ' is-done' : enabled ? '' : ' is-locked';
        const to = `${step.to}${id && !isCurrent ? `?a=${encodeURIComponent(id)}` : ''}`;
        const content = (
          <>
            <span className="step__num" aria-hidden="true">
              {done && !isCurrent ? <Check size={15} strokeWidth={2.6} /> : step.num}
            </span>
            <span className="step__text">
              <span className="step__label">{t(step.label)}</span>
              <span className="step__title">{t(step.title)}</span>
            </span>
            {done && !isCurrent ? <span className="sr-only">{t('(completed)')}</span> : null}
          </>
        );

        if (!enabled) {
          return (
            <span key={step.key} className={`step${stateClass}`} aria-disabled="true">
              {content}
            </span>
          );
        }

        return (
          <Link
            key={step.key}
            to={to}
            className={`step${stateClass}`}
            aria-current={isCurrent ? 'step' : undefined}
          >
            {content}
          </Link>
        );
      })}
    </nav>
  );
}
