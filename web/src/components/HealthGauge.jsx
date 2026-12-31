import { formatScore, healthTone } from '../lib/format.js';
import { useI18n } from '../i18n/index.jsx';

export function HealthGauge({ score, status }) {
  const { t } = useI18n();
  const tone = healthTone(status);
  const radius = 72;
  const circumference = 2 * Math.PI * radius;
  const value = Number(score) || 0;
  const progress = Math.max(0, Math.min(1, value / 100));

  return (
    <div className="health-gauge">
      <svg
        viewBox="0 0 180 180"
        role="img"
        aria-label={t('Soil health score {score} out of 100, rated {status}', {
          score: formatScore(value),
          status: t(status || ''),
        })}
      >
        <circle className="health-gauge__track" cx="90" cy="90" r={radius} />
        <circle
          className={`health-gauge__value health-gauge__value--${tone}`}
          cx="90"
          cy="90"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
        />
      </svg>
      <div className="health-gauge__center" aria-hidden="true">
        <span className="health-gauge__score">{formatScore(value)}</span>
        <span className="health-gauge__of mono">{t('out of 100')}</span>
      </div>
    </div>
  );
}
