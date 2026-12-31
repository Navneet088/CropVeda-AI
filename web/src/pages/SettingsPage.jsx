import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, CircleAlert, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { SUPPORTED_LANGUAGES } from '../lib/constants.js';
import { formatDate, initialsOf } from '../lib/format.js';
import { LanguageToggle } from '../components/LanguageToggle.jsx';
import { SelectField, TextField } from '../components/FormFields.jsx';

export function SettingsPage() {
  const { user, config, updateProfile, logout } = useAuth();
  const { t, localize } = useI18n();
  const navigate = useNavigate();
  const [values, setValues] = useState({
    fullName: user.fullName || '',
    farmName: user.farmName || '',
    location: user.location || '',
    preferredLanguage: user.preferredLanguage || 'en-IN',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  function update(field, value) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => (previous[field] ? { ...previous, [field]: '' } : previous));
    setSaved(false);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    if (values.fullName.trim().length < 2) nextErrors.fullName = 'Enter your full name.';
    if (values.farmName.trim().length > 120) nextErrors.farmName = 'Keep the farm name under 120 characters.';
    if (values.location.trim().length > 120) nextErrors.location = 'Keep the location under 120 characters.';
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    setFormError('');
    setSaved(false);
    try {
      await updateProfile({
        fullName: values.fullName.trim(),
        farmName: values.farmName.trim() || null,
        location: values.location.trim() || null,
        preferredLanguage: values.preferredLanguage,
      });
      setSaved(true);
    } catch (error) {
      if (error.fields) setErrors(error.fields);
      setFormError(localize(error.message || 'Your profile could not be saved. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="page page--narrow">
      <header className="page-head">
        <div className="page-head__text">
          <span className="eyebrow">{t('Account')}</span>
          <h1 className="page-title">{t('Settings')}</h1>
          <p className="lede">
            {t('Keep your name, farm and language current. CropVeda AI uses them for reports, the voice summary and prefilling your field readings.')}
          </p>
        </div>
      </header>

      <div className="settings-grid">
        <form className="card form-card" onSubmit={handleSubmit} noValidate aria-labelledby="profile-form-title">
          <div className="card__head">
            <div className="card__title-group">
              <span className="eyebrow">{t('Field profile')}</span>
              <h2 id="profile-form-title" className="card__title">
                {t('Your details')}
              </h2>
              <p className="card__sub">
                {t('These details never go to the AI model. They appear on your PDF report and in the spoken summary.')}
              </p>
            </div>
          </div>

          <div className="settings-lang">
            <div>
              <span className="settings-lang__label">{t('App display language')}</span>
              <p className="small muted">
                {t('Switches the whole app between English and Hindi straight away.')}
              </p>
            </div>
            <LanguageToggle />
          </div>

          {formError ? (
            <div className="alert alert--error" role="alert">
              <CircleAlert size={17} aria-hidden="true" />
              <span>{localize(formError)}</span>
            </div>
          ) : null}
          {saved ? (
            <div className="alert alert--success" role="status">
              <CheckCircle2 size={17} aria-hidden="true" />
              <span>{t('Profile saved. Your next report and voice summary will use these details.')}</span>
            </div>
          ) : null}

          <div className="form-grid">
            <TextField
              id="fullName"
              label={t('Full name')}
              value={values.fullName}
              onChange={(value) => update('fullName', value)}
              error={errors.fullName ? localize(errors.fullName) : ''}
              autoComplete="name"
              maxLength={120}
              className="field--full"
            />
            <TextField
              id="farmName"
              label={t('Farm or plot name')}
              value={values.farmName}
              onChange={(value) => update('farmName', value)}
              error={errors.farmName ? localize(errors.farmName) : ''}
              hint={t('Optional. Shown on the PDF report.')}
              placeholder={t('e.g. Shivneri farm')}
              maxLength={120}
            />
            <TextField
              id="location"
              label={t('Village, town or district')}
              value={values.location}
              onChange={(value) => update('location', value)}
              error={errors.location ? localize(errors.location) : ''}
              hint={t('Optional. Helps you recognise your reports.')}
              placeholder={t('e.g. Nashik, Maharashtra')}
              maxLength={120}
            />
            <SelectField
              id="preferredLanguage"
              label={t('Voice and report language')}
              value={values.preferredLanguage}
              onChange={(value) => update('preferredLanguage', value)}
              options={SUPPORTED_LANGUAGES.map((item) => ({ value: item.code, label: item.label }))}
              error={errors.preferredLanguage ? localize(errors.preferredLanguage) : ''}
              hint={t('Used for the spoken summary and future voice features. The app display language is set above.')}
              placeholder={t('Choose a language')}
            />
            <TextField
              id="emailReadOnly"
              label={t('Email address')}
              value={user.email}
              onChange={() => {}}
              hint={t('You sign in with this email. It cannot be changed here.')}
              disabled
              autoComplete="email"
            />
          </div>

          <div className="form-actions">
            <button type="submit" className="btn btn--lg" disabled={saving}>
              {saving ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  {t('Saving…')}
                </>
              ) : (
                t('Save changes')
              )}
            </button>
          </div>
        </form>

        <div className="stack-24">
          <section className="card" aria-labelledby="account-title">
            <div className="row">
              <span className="avatar avatar--lg" aria-hidden="true">
                {initialsOf(user.fullName)}
              </span>
              <div className="stack-8 grow">
                <h2 id="account-title" className="card__title">
                  {user.fullName}
                </h2>
                <p className="small muted">{user.email}</p>
              </div>
            </div>
            <hr className="divider" />
            <dl className="account-facts">
              <div>
                <dt className="eyebrow">{t('Member since')}</dt>
                <dd>{formatDate(user.createdAt)}</dd>
              </div>
              <div>
                <dt className="eyebrow">{t('Image hold time')}</dt>
                <dd>{t('About {minutes} minutes', { minutes: config.artifactTtlMinutes })}</dd>
              </div>
            </dl>
            <button type="button" className="btn btn--secondary btn--block" onClick={handleSignOut} disabled={signingOut}>
              {signingOut ? <span className="spinner" aria-hidden="true" /> : <LogOut size={17} aria-hidden="true" />}
              {signingOut ? t('Signing out…') : t('Sign out')}
            </button>
          </section>

          <section className="card" aria-labelledby="privacy-title">
            <div className="card__title-group">
              <span className="eyebrow">
                <ShieldCheck size={14} aria-hidden="true" /> {t('Privacy')}
              </span>
              <h2 id="privacy-title" className="card__title">
                {t('What is kept where')}
              </h2>
            </div>
            <ul className="privacy-list">
              <li>
                <strong>{t('Saved with your account')}</strong>
                <span>{t('Soil type, crop shortlist, fertilizer plan, health score and field notes.')}</span>
              </li>
              <li>
                <strong>{t('Kept only briefly')}</strong>
                <span>
                  {t('Your soil photo, Grad-CAM overlay, SHAP chart and PDF report live in a temporary cache that clears about {minutes} minutes after your last step.', { minutes: config.artifactTtlMinutes })}
                </span>
              </li>
              <li>
                <strong>{t('Never sent to the AI model')}</strong>
                <span>{t('Your name, email address and location stay out of explanation prompts.')}</span>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
