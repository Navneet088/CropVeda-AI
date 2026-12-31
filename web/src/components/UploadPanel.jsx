import { useCallback, useRef, useState } from 'react';
import { Camera, CircleAlert, ImagePlus, Upload } from 'lucide-react';
import { formatBytes } from '../lib/format.js';
import { useI18n } from '../i18n/index.jsx';
import { CameraCapture } from './CameraCapture.jsx';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function UploadPanel({
  onSelect,
  onCancel,
  submitting = false,
  error = '',
  maxBytes = 5 * 1024 * 1024,
  title = null,
  text = null,
  cameraTitle = null,
  cameraHint = null,
  filenamePrefix = 'soil',
  footnote = null,
}) {
  const { t, localize } = useI18n();
  const [localError, setLocalError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const inputRef = useRef(null);

  const handleFile = useCallback(
    (file) => {
      if (!file) return;
      setLocalError('');
      if (!ACCEPTED_TYPES.includes(file.type)) {
        setLocalError(t('Upload a JPG, PNG or WebP photo.'));
        return;
      }
      if (file.size > maxBytes) {
        setLocalError(t('That photo is larger than {size}. Choose a smaller one.', { size: formatBytes(maxBytes) }));
        return;
      }
      onSelect(file);
    },
    [maxBytes, onSelect, t],
  );

  const closeCamera = useCallback(() => setCameraOpen(false), []);
  const displayError = localError || localize(error);
  const titleText = localize(title || 'Add a photo of your soil');
  const bodyText = localize(text || 'A clear, well-lit close-up of topsoil from your field works best — a handful on a plain sheet or in your palm, with the whole frame filled by soil.');
  const cameraTitleText = localize(cameraTitle || 'Take a soil photo');
  const cameraHintText = localize(cameraHint || 'Hold the camera close to the soil in even daylight and keep the frame steady.');
  const footnoteText = localize(footnote || 'Photos are used only for this prediction and are kept in a temporary cache that clears itself.');

  return (
    <section className={`card upload-card${dragOver ? ' is-dragging' : ''}`} aria-labelledby="upload-title">
      <div
        className="dropzone"
        onDragOver={(event) => {
          event.preventDefault();
          if (!submitting) setDragOver(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setDragOver(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          if (submitting) return;
          handleFile(event.dataTransfer?.files?.[0]);
        }}
      >
        <span className="dropzone__icon" aria-hidden="true">
          <ImagePlus size={26} />
        </span>
        <h2 id="upload-title" className="dropzone__title">
          {titleText}
        </h2>
        <p className="dropzone__text">{bodyText}</p>
        <div className="dropzone__actions">
          <button
            type="button"
            className="btn btn--lg"
            onClick={() => inputRef.current?.click()}
            disabled={submitting}
          >
            <Upload size={18} aria-hidden="true" />
            {t('Choose photo')}
          </button>
          <button
            type="button"
            className="btn btn--secondary btn--lg"
            onClick={() => setCameraOpen(true)}
            disabled={submitting}
          >
            <Camera size={18} aria-hidden="true" />
            {t('Take photo')}
          </button>
        </div>
        <p className="tiny muted dropzone__hint">
          {t('JPG, PNG or WebP · up to {size}', { size: formatBytes(maxBytes) })}
        </p>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            handleFile(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </div>

      {displayError ? (
        <div className="alert alert--error upload-card__error" role="alert">
          <CircleAlert size={17} aria-hidden="true" />
          <span>{displayError}</span>
        </div>
      ) : null}

      <div className="row row--between upload-card__foot">
        <p className="tiny muted">{footnoteText}</p>
        {onCancel ? (
          <button type="button" className="btn btn--ghost btn--sm" onClick={onCancel} disabled={submitting}>
            {t('Cancel')}
          </button>
        ) : null}
      </div>

      {cameraOpen ? (
        <CameraCapture
          title={cameraTitleText}
          hint={cameraHintText}
          filenamePrefix={filenamePrefix}
          onClose={closeCamera}
          onCapture={(file) => {
            setCameraOpen(false);
            setLocalError('');
            onSelect(file);
          }}
        />
      ) : null}
    </section>
  );
}
