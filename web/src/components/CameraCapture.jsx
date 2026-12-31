import { useEffect, useId, useRef, useState } from 'react';
import { Camera, CircleAlert, X } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

/**
 * Modal camera capture used by both the soil photo panel and the leaf scan
 * page. The captured frame becomes a JPEG File handed to `onCapture`; nothing
 * is uploaded from here.
 */
export function CameraCapture({
  onCapture,
  onClose,
  title = null,
  hint = null,
  filenamePrefix = 'soil',
}) {
  const { t, localize } = useI18n();
  const videoRef = useRef(null);
  const titleId = useId();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let stream = null;
    let cancelled = false;

    async function start() {
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setError(t('Camera capture needs a secure connection (HTTPS or localhost). Upload a photo instead.'));
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(t('Camera capture is not supported in this browser. Upload a photo instead.'));
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          if (!cancelled) setReady(true);
        }
      } catch {
        if (!cancelled) {
          setError(t('Could not open the camera. Allow camera access in your browser, or upload a photo instead.'));
        }
      }
    }

    start();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
    // The camera only starts once when the dialog opens; error copy is
    // resolved through localize() below so late language switches still work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function onKey(event) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      setError(t('Could not capture the photo. Please try again.'));
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError(t('Could not capture the photo. Please try again.'));
          return;
        }
        onCapture(new File([blob], `${filenamePrefix}-${Date.now()}.jpg`, { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.9,
    );
  }

  return (
    <div className="modal-scrim" role="presentation" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="row row--between">
          <h2 id={titleId} className="modal__title">
            {localize(title || 'Take a soil photo')}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Close camera')}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <p className="small muted">
          {localize(hint || 'Hold the camera close to the soil in even daylight and keep the frame steady.')}
        </p>
        <div className="camera-frame">
          <video ref={videoRef} className="camera-video" playsInline muted autoPlay />
          {error ? (
            <div className="camera-frame__error">
              <CircleAlert size={20} aria-hidden="true" />
              <p>{localize(error)}</p>
            </div>
          ) : null}
        </div>
        <div className="row row--between">
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button type="button" className="btn" onClick={capture} disabled={!ready || Boolean(error)}>
            <Camera size={17} aria-hidden="true" />
            {t('Capture photo')}
          </button>
        </div>
      </div>
    </div>
  );
}
