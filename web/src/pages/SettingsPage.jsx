import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  CircleAlert,
  Download,
  KeyRound,
  Link2,
  LogOut,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useI18n } from '../i18n/index.jsx';
import { SUPPORTED_LANGUAGES } from '../lib/constants.js';
import { formatDate, initialsOf } from '../lib/format.js';
import { accountErrorMessage } from '../lib/accountErrors.js';
import { LanguageToggle } from '../components/LanguageToggle.jsx';
import { SelectField, TextField } from '../components/FormFields.jsx';
import { GoogleButton } from '../components/GoogleButton.jsx';

export function SettingsPage() {
  const {
    user,
    config,
    googleClientId,
    updateProfile,
    changePassword,
    linkGoogle,
    unlinkGoogle,
    exportData,
    deleteAccount,
    logout,
  } = useAuth();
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

  // Password change
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordFormError, setPasswordFormError] = useState('');
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  // Google link / unlink
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleStatus, setGoogleStatus] = useState('');
  const [googleError, setGoogleError] = useState('');

  // Export and deletion
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const [exportError, setExportError] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteErrors, setDeleteErrors] = useState({});
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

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

  function updatePassword(field, value) {
    setPasswords((previous) => ({ ...previous, [field]: value }));
    setPasswordErrors((previous) => (previous[field] ? { ...previous, [field]: '' } : previous));
    setPasswordChanged(false);
  }

  async function handlePasswordChange(event) {
    event.preventDefault();
    const nextErrors = {};
    if (!passwords.currentPassword) nextErrors.currentPassword = 'Enter your current password.';
    if (passwords.newPassword.length < 10) {
      nextErrors.newPassword = 'Use at least 10 characters.';
    } else if (!/[A-Za-z]/.test(passwords.newPassword) || !/[0-9]/.test(passwords.newPassword)) {
      nextErrors.newPassword = 'Include at least one letter and one number.';
    }
    if (!passwords.confirmPassword) {
      nextErrors.confirmPassword = 'Enter your new password again.';
    } else if (passwords.newPassword !== passwords.confirmPassword) {
      nextErrors.confirmPassword = 'The new passwords do not match.';
    }
    if (Object.keys(nextErrors).length) {
      setPasswordErrors(nextErrors);
      return;
    }

    setChangingPassword(true);
    setPasswordFormError('');
    setPasswordChanged(false);
    try {
      await changePassword({
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPasswordErrors({});
      setPasswordChanged(true);
    } catch (error) {
      if (error.fields) setPasswordErrors(error.fields);
      setPasswordFormError(
        accountErrorMessage(error, 'Your password could not be changed. Please try again.'),
      );
    } finally {
      setChangingPassword(false);
    }
  }

  const handleLinkGoogle = useCallback(
    async (credential) => {
      setGoogleBusy(true);
      setGoogleStatus('');
      setGoogleError('');
      try {
        await linkGoogle(credential);
        setGoogleStatus('Google account linked. You can now use it to sign in.');
      } catch (error) {
        setGoogleError(accountErrorMessage(error, 'Could not link Google. Please try again.'));
      } finally {
        setGoogleBusy(false);
      }
    },
    [linkGoogle],
  );

  async function handleUnlinkGoogle() {
    setGoogleBusy(true);
    setGoogleStatus('');
    setGoogleError('');
    try {
      await unlinkGoogle();
      setGoogleStatus('Google account unlinked.');
    } catch (error) {
      setGoogleError(accountErrorMessage(error, 'Could not unlink Google. Please try again.'));
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleExport() {
    setExporting(true);
    setExportMessage('');
    setExportError('');
    try {
      await exportData();
      setExportMessage('Your data file has been downloaded.');
    } catch (error) {
      setExportError(accountErrorMessage(error, 'Your data could not be exported. Please try again.'));
    } finally {
      setExporting(false);
    }
  }

  async function handleDeleteAccount(event) {
    event.preventDefault();
    const nextErrors = {};
    if (deleteConfirm !== 'DELETE') nextErrors.confirm = 'Type DELETE exactly to confirm.';
    if (user.hasPassword && !deletePassword) nextErrors.password = 'Enter your password.';
    if (Object.keys(nextErrors).length) {
      setDeleteErrors(nextErrors);
      return;
    }

    setDeleting(true);
    setDeleteError('');
    setDeleteErrors({});
    try {
      await deleteAccount({ password: deletePassword || undefined });
      navigate('/login', { replace: true });
    } catch (error) {
      if (error.fields) setDeleteErrors(error.fields);
      setDeleteError(accountErrorMessage(error, 'Your account could not be deleted. Please try again.'));
    } finally {
      setDeleting(false);
    }
  }

  const passwordPanelDisabled = changingPassword || googleBusy;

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
            <p className="settings-privacy-link">
              <Link className="link-btn" to="/privacy">
                {t('Read the full privacy notice')}
              </Link>
            </p>
          </section>
        </div>

        <section className="card form-card" aria-labelledby="security-title">
          <div className="card__head">
            <div className="card__title-group">
              <span className="eyebrow">
                <KeyRound size={14} aria-hidden="true" /> {t('Sign-in & security')}
              </span>
              <h2 id="security-title" className="card__title">
                {t('How you sign in')}
              </h2>
              <p className="card__sub">
                {t('Manage your password and connected Google account.')}
              </p>
            </div>
          </div>

          <div className="settings-signin">
            <div className="settings-signin__head">
              <div>
                <h3 className="settings-signin__title">{t('Google sign-in')}</h3>
                <p className="small muted">
                  {user.googleLinked
                    ? t('Your Google account is connected. You can use it to sign in.')
                    : t('Connect the Google account with this same email address to sign in with one tap.')}
                </p>
              </div>
              <span className={`badge ${user.googleLinked ? 'badge--good' : 'badge--neutral'}`}>
                {user.googleLinked ? t('Linked') : t('Not linked')}
              </span>
            </div>

            {googleError ? (
              <div className="alert alert--error" role="alert">
                <CircleAlert size={17} aria-hidden="true" />
                <span>{localize(googleError)}</span>
              </div>
            ) : null}
            {googleStatus ? (
              <div className="alert alert--success" role="status">
                <CheckCircle2 size={17} aria-hidden="true" />
                <span>{localize(googleStatus)}</span>
              </div>
            ) : null}

            {googleClientId ? (
              user.googleLinked ? (
                <div className="settings-actions">
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={handleUnlinkGoogle}
                    disabled={googleBusy || !user.hasPassword}
                  >
                    {googleBusy ? <span className="spinner" aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
                    {googleBusy ? t('Unlinking…') : t('Unlink Google')}
                  </button>
                  {!user.hasPassword ? (
                    <span className="small muted">{t('Google is your only sign-in method, so it cannot be removed.')}</span>
                  ) : null}
                </div>
              ) : (
                <div className="settings-google-slot">
                  <GoogleButton clientId={googleClientId} onCredential={handleLinkGoogle} disabled={googleBusy} />
                </div>
              )
            ) : (
              <p className="small muted">{t('Google sign-in is not set up on this server.')}</p>
            )}
          </div>

          <hr className="divider settings-divider" />

          <div className="settings-signin">
            <div>
              <h3 className="settings-signin__title">{t('Password')}</h3>
              <p className="small muted">
                {user.hasPassword
                  ? t('Use at least 10 characters with a letter and a number. Changing your password signs out other devices.')
                  : t('This account signs in with Google only, so there is no password to change.')}
              </p>
            </div>

            {user.hasPassword ? (
              <form className="settings-password-form" onSubmit={handlePasswordChange} noValidate>
                {passwordFormError ? (
                  <div className="alert alert--error" role="alert">
                    <CircleAlert size={17} aria-hidden="true" />
                    <span>{localize(passwordFormError)}</span>
                  </div>
                ) : null}
                {passwordChanged ? (
                  <div className="alert alert--success" role="status">
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>{t('Password updated. Other devices have been signed out.')}</span>
                  </div>
                ) : null}

                <TextField
                  id="currentPassword"
                  label={t('Current password')}
                  type="password"
                  value={passwords.currentPassword}
                  onChange={(value) => updatePassword('currentPassword', value)}
                  error={passwordErrors.currentPassword ? localize(passwordErrors.currentPassword) : ''}
                  autoComplete="current-password"
                  maxLength={128}
                />
                <div className="form-grid">
                  <TextField
                    id="newPassword"
                    label={t('New password')}
                    type="password"
                    value={passwords.newPassword}
                    onChange={(value) => updatePassword('newPassword', value)}
                    error={passwordErrors.newPassword ? localize(passwordErrors.newPassword) : ''}
                    hint={t('At least 10 characters, with a letter and a number.')}
                    autoComplete="new-password"
                    maxLength={128}
                  />
                  <TextField
                    id="confirmNewPassword"
                    label={t('Confirm new password')}
                    type="password"
                    value={passwords.confirmPassword}
                    onChange={(value) => updatePassword('confirmPassword', value)}
                    error={passwordErrors.confirmPassword ? localize(passwordErrors.confirmPassword) : ''}
                    autoComplete="new-password"
                    maxLength={128}
                  />
                </div>
                <div className="form-actions">
                  <button type="submit" className="btn btn--secondary" disabled={passwordPanelDisabled}>
                    {changingPassword ? <span className="spinner" aria-hidden="true" /> : null}
                    {changingPassword ? t('Updating password…') : t('Update password')}
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        </section>

        <section className="card form-card" aria-labelledby="data-title">
          <div className="card__head">
            <div className="card__title-group">
              <span className="eyebrow">
                <ShieldCheck size={14} aria-hidden="true" /> {t('Data & privacy')}
              </span>
              <h2 id="data-title" className="card__title">
                {t('Your data')}
              </h2>
              <p className="card__sub">
                {t('Download a copy of your saved data or permanently delete your account.')}
              </p>
            </div>
          </div>

          {exportError ? (
            <div className="alert alert--error" role="alert">
              <CircleAlert size={17} aria-hidden="true" />
              <span>{localize(exportError)}</span>
            </div>
          ) : null}
          {exportMessage ? (
            <div className="alert alert--success" role="status">
              <CheckCircle2 size={17} aria-hidden="true" />
              <span>{localize(exportMessage)}</span>
            </div>
          ) : null}

          <div className="settings-actions">
            <button type="button" className="btn btn--secondary" onClick={handleExport} disabled={exporting}>
              {exporting ? <span className="spinner" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
              {exporting ? t('Exporting…') : t('Download my data')}
            </button>
            <span className="small muted">{t('Includes your profile, soil tests, leaf scans and weather history as a JSON file.')}</span>
          </div>

          <div className="danger-zone">
            <h3 className="danger-zone__title">
              <Trash2 size={16} aria-hidden="true" /> {t('Delete account')}
            </h3>
            <p className="small muted">
              {t('Deleting your account removes your saved soil tests, leaf scans, weather history and profile permanently. This cannot be undone.')}
            </p>

            {deleteError ? (
              <div className="alert alert--error" role="alert">
                <CircleAlert size={17} aria-hidden="true" />
                <span>{localize(deleteError)}</span>
              </div>
            ) : null}

            <form className="settings-delete-form" onSubmit={handleDeleteAccount} noValidate>
              <TextField
                id="deleteConfirm"
                label={t('Type DELETE to confirm')}
                value={deleteConfirm}
                onChange={(value) => {
                  setDeleteConfirm(value);
                  setDeleteErrors((previous) => (previous.confirm ? { ...previous, confirm: '' } : previous));
                }}
                error={deleteErrors.confirm ? localize(deleteErrors.confirm) : ''}
                placeholder="DELETE"
                autoComplete="off"
                maxLength={20}
              />
              {user.hasPassword ? (
                <TextField
                  id="deletePassword"
                  label={t('Current password')}
                  type="password"
                  value={deletePassword}
                  onChange={(value) => {
                    setDeletePassword(value);
                    setDeleteErrors((previous) => (previous.password ? { ...previous, password: '' } : previous));
                  }}
                  error={deleteErrors.password ? localize(deleteErrors.password) : ''}
                  autoComplete="current-password"
                  maxLength={128}
                />
              ) : null}
              <div className="form-actions">
                <button
                  type="submit"
                  className="btn btn--danger-solid"
                  disabled={deleting || deleteConfirm !== 'DELETE'}
                >
                  {deleting ? <span className="spinner" aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
                  {deleting ? t('Deleting account…') : t('Delete account permanently')}
                </button>
              </div>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
