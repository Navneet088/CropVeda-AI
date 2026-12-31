import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/index.jsx';

let scriptPromise = null;

function loadGisScript() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => {
        if (window.google?.accounts?.id) resolve(window.google);
        else reject(new Error('Google Identity Services did not initialise.'));
      };
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error('Google script failed to load.'));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

export function GoogleButton({ clientId, onCredential, disabled = false }) {
  const { t } = useI18n();
  const containerRef = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadGisScript()
      .then((google) => {
        if (cancelled || !containerRef.current) return;
        const width = Math.max(220, Math.min(360, containerRef.current.clientWidth || 320));
        google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response?.credential) onCredential(response.credential);
          },
          ux_mode: 'popup',
        });
        google.accounts.id.renderButton(containerRef.current, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          logo_alignment: 'left',
          width,
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, onCredential]);

  if (failed) {
    return (
      <p className="small muted" role="status">
        {t('Google sign-in could not load right now. Use your email and password instead.')}
      </p>
    );
  }

  return (
    <div
      ref={containerRef}
      className="google-slot"
      style={{ pointerEvents: disabled ? 'none' : undefined, opacity: disabled ? 0.6 : 1 }}
    />
  );
}
