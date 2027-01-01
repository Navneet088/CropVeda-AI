import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { LogoMark } from '../components/Logo.jsx';
import { LanguageToggle } from '../components/LanguageToggle.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';

export function PrivacyPage() {
  const { user, config } = useAuth();
  const { t } = useI18n();
  const minutes = config.artifactTtlMinutes;

  return (
    <div className="legal-page">
      <header className="legal-top">
        <Link className="legal-brand" to="/" aria-label={t('CropVeda AI home')}>
          <LogoMark size={34} />
          <span className="brand-text">
            <span className="brand-name">CropVeda AI</span>
            <span className="brand-tag">{t('Field advisory')}</span>
          </span>
        </Link>
        <div className="legal-top__tools">
          <LanguageToggle />
          <Link className="auth-home-link" to="/">
            <ArrowLeft size={15} aria-hidden="true" />
            {t('Home')}
          </Link>
        </div>
      </header>

      <main className="legal-wrap">
        <article className="card legal-card" aria-labelledby="privacy-page-title">
          <span className="eyebrow eyebrow--accent">
            <ShieldCheck size={14} aria-hidden="true" /> {t('Privacy')}
          </span>
          <h1 id="privacy-page-title" className="page-title">
            {t('Privacy notice')}
          </h1>
          <p className="lede">
            {t('CropVeda AI is a field advisory tool. This notice explains what the app saves, which outside services it uses and how you can export or delete your data.')}
          </p>
          <p className="small muted">{t('Last updated: 1 January 2027')}</p>

          <section className="legal-section">
            <h2>{t('What we save')}</h2>
            <ul className="legal-list">
              <li>
                {t('Your account: name, email address, language preference and, if you add them, farm name and location. If you link Google, we also store your Google account ID and profile photo URL.')}
              </li>
              <li>
                {t('Your work: soil photos and readings, soil type, crop and fertilizer results, health scores, leaf scans, weather lookups and the notes shown on your reports.')}
              </li>
            </ul>
          </section>

          <section className="legal-section">
            <h2>{t('Photos and reports')}</h2>
            <p>
              {t('Soil photos, Grad-CAM heatmaps, SHAP charts, leaf photos and PDF reports are kept in a temporary server cache. They are cleared about {minutes} minutes after your last step and are never stored in your account record.', { minutes })}
            </p>
          </section>

          <section className="legal-section">
            <h2>{t('Outside services')}</h2>
            <ul className="legal-list">
              <li>
                {t('Google Sign-In checks who you are when you choose Google. Weather lookups send the place you search to Google Weather. Mandi Bhav fetches daily mandi prices from data.gov.in on the server; your state and date choices are not shared with data.gov.in. AI explanations are sent to the configured AI provider without your name, email or location.')}
              </li>
              <li>
                {t('API keys stay on the server and are never sent to your browser.')}
              </li>
            </ul>
          </section>

          <section className="legal-section">
            <h2>{t('Cookies and sessions')}</h2>
            <p>
              {t('When you sign in, one secure, HttpOnly session cookie keeps you signed in. We do not use advertising cookies, analytics trackers or third-party pixels.')}
            </p>
          </section>

          <section className="legal-section">
            <h2>{t('Your choices')}</h2>
            <p>
              {t('You can change your profile and password, link or unlink Google, download a JSON copy of your data and delete your account from Settings. Deleting your account also removes saved analyses, leaf scans and weather history.')}
            </p>
            <div className="legal-actions">
              <Link className="btn btn--secondary" to={user ? '/settings' : '/login'}>
                {user ? t('Open settings') : t('Sign in')}
              </Link>
              <Link className="btn btn--ghost" to="/">
                {t('Back to home')}
              </Link>
            </div>
          </section>

          <section className="legal-section">
            <h2>{t('Important note')}</h2>
            <p>
              {t('This is a project advisory tool and not an official laboratory report. For privacy questions or requests, open an issue on the CropVeda AI GitHub repository.')}
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
