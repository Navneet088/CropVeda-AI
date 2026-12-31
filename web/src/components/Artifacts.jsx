import { useEffect, useState } from 'react';
import { Clock, MoveHorizontal } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { artifactUrl } from '../lib/api.js';
import { useI18n } from '../i18n/index.jsx';

export function ExpiredArtifact({ title = null, compact = false }) {
  const { config } = useAuth();
  const { t, localize } = useI18n();
  return (
    <div className={`artifact-empty${compact ? ' artifact-empty--compact' : ''}`}>
      <span className="artifact-empty__icon" aria-hidden="true">
        <Clock size={compact ? 18 : 22} />
      </span>
      <p className="artifact-empty__title">{localize(title || 'Image no longer kept')}</p>
      <p className="small muted">
        {t(
          'Photos and charts are cleared automatically about {minutes} minutes after your last step. Your saved scores and notes stay in your history.',
          { minutes: config.artifactTtlMinutes },
        )}
      </p>
    </div>
  );
}

export function GradCamViewer({ analysisId, available }) {
  const { t } = useI18n();
  const [pos, setPos] = useState(56);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
    setPos(56);
  }, [analysisId]);

  if (!available || broken) {
    return <ExpiredArtifact title="Grad-CAM overlay no longer available" />;
  }

  const base = `/api/analyses/${analysisId}/artifacts`;

  return (
    <figure className="gradcam">
      <div className="compare" style={{ '--pos': `${pos}%` }}>
        <img
          src={`${base}/image`}
          alt={t('Soil photo used for the analysis')}
          className="compare__img"
          onError={() => setBroken(true)}
        />
        <img
          src={`${base}/gradcam`}
          alt={t('Grad-CAM overlay showing which parts of the photo influenced the prediction')}
          className="compare__img compare__img--overlay"
          onError={() => setBroken(true)}
        />
        <span className="compare__tag compare__tag--left">{t('Grad-CAM')}</span>
        <span className="compare__tag compare__tag--right">{t('Original')}</span>
        <span className="compare__handle" aria-hidden="true">
          <span className="compare__knob">
            <MoveHorizontal size={18} />
          </span>
        </span>
        <input
          className="compare__range"
          type="range"
          min="0"
          max="100"
          step="1"
          value={pos}
          onChange={(event) => setPos(Number(event.target.value))}
          aria-label={t('Compare the original soil photo with the Grad-CAM overlay')}
          aria-valuetext={t('{pos}% Grad-CAM overlay', { pos })}
        />
      </div>
      <figcaption className="gradcam__caption small muted">
        {t('Warm areas in the overlay had the most influence on the soil-type prediction; cooler areas had less. Drag the handle to compare. Grad-CAM shows where the model looked, not a measured soil property.')}
      </figcaption>
    </figure>
  );
}

export function ArtifactImage({ analysisId, kind, alt, className = '', compactFallback = true, fallbackTitle }) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [analysisId, kind]);

  if (broken) return <ExpiredArtifact title={fallbackTitle} compact={compactFallback} />;

  return (
    <img
      src={artifactUrl(analysisId, kind)}
      alt={alt}
      className={className}
      onError={() => setBroken(true)}
      loading="lazy"
    />
  );
}
