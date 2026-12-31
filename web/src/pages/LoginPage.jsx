import { useCallback, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CircleAlert, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { TextField } from '../components/FormFields.jsx';
import { GoogleButton } from '../components/GoogleButton.jsx';
import { LanguageToggle } from '../components/LanguageToggle.jsx';
import { LogoMark } from '../components/Logo.jsx';
import { useI18n } from '../i18n/index.jsx';
import { accountErrorMessage } from '../lib/accountErrors.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(mode, values) {
  const errors = {};
  if (mode === 'register') {
    if (values.fullName.trim().length < 2) errors.fullName = 'Enter your full name.';
  }
  if (!EMAIL_PATTERN.test(values.email.trim())) errors.email = 'Enter a valid email address.';
  if (!values.password) {
    errors.password = 'Enter your password.';
  } else if (mode === 'register') {
    if (values.password.length < 10) errors.password = 'Use at least 10 characters.';
    else if (!/[A-Za-z]/.test(values.password) || !/[0-9]/.test(values.password)) {
      errors.password = 'Include at least one letter and one number.';
    }
  }
  return errors;
}

export function LoginPage({ initialMode = 'signin' }) {
  const { user, login, register, loginWithGoogle, googleClientId } = useAuth();
  const { t, localize } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState(initialMode === 'register' ? 'register' : 'signin');
  const [values, setValues] = useState({ fullName: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const from = location.state?.from;
  const destination = typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/';

  const handleGoogle = useCallback(
    async (credential) => {
      setGoogleBusy(true);
      setFormError('');
      try {
        await loginWithGoogle(credential);
        navigate(destination, { replace: true });
      } catch (error) {
        setFormError(
          localize(accountErrorMessage(error, 'Google sign-in failed. Try your email and password instead.')),
        );
      } finally {
        setGoogleBusy(false);
      }
    },
    [destination, loginWithGoogle, localize, navigate],
  );

  if (user) return <Navigate to={destination} replace />;

  function update(field, value) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => (previous[field] ? { ...previous, [field]: '' } : previous));
  }

  function switchMode(nextMode) {
    if (submitting || nextMode === mode) return;
    navigate(nextMode === 'register' ? '/signup' : '/login', { replace: true });
    setMode(nextMode);
    setErrors({});
    setFormError('');
    setValues((previous) => ({ fullName: '', email: previous.email, password: '' }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = validate(mode, values);
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setSubmitting(true);
    setFormError('');
    try {
      if (mode === 'signin') {
        await login({ email: values.email.trim(), password: values.password });
      } else {
        await register({ fullName: values.fullName.trim(), email: values.email.trim(), password: values.password });
      }
      navigate(destination, { replace: true });
    } catch (error) {
      if (error.fields) setErrors(error.fields);
      setFormError(localize(error.message || 'Something went wrong. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  const busy = submitting || googleBusy;

  return (
    <div className="auth">
      <section className="auth-main">
        <div className="auth-card">
          <div className="auth-topline">
            <Link className="auth-brand" to="/" aria-label={t('Back to CropVeda AI home')}>
              <LogoMark size={38} />
              <span className="brand-text">
                <span className="brand-name">CropVeda AI</span>
                <span className="brand-tag">{t('Field advisory')}</span>
              </span>
            </Link>
            <div className="auth-topline__tools">
              <LanguageToggle />
              <Link className="auth-home-link" to="/">
                <ArrowLeft size={15} aria-hidden="true" />
                {t('Home')}
              </Link>
            </div>
          </div>

          <div className="auth-card__head">
            <span className="eyebrow eyebrow--accent">
              {mode === 'signin' ? t('Your field desk') : t('A better place for your field notes')}
            </span>
            <h1>{mode === 'signin' ? t('Welcome back.') : t('Create your account.')}</h1>
            <p className="muted">
              {mode === 'signin'
                ? t('Sign in to pick up your saved soil tests, crop guidance and field notes.')
                : t('Keep your soil tests, crop guidance and field notes together.')}
            </p>
          </div>

          <div className="auth-tabs" role="tablist" aria-label={t('Account access')}>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              className="auth-tab"
              onClick={() => switchMode('signin')}
              disabled={busy}
            >
              {t('Sign in')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className="auth-tab"
              onClick={() => switchMode('register')}
              disabled={busy}
            >
              {t('Create account')}
            </button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {formError ? (
              <div className="alert alert--error" role="alert">
                <CircleAlert size={17} aria-hidden="true" />
                <span>{localize(formError)}</span>
              </div>
            ) : null}

            {mode === 'register' ? (
              <TextField
                id="fullName"
                label={t('Full name')}
                value={values.fullName}
                onChange={(value) => update('fullName', value)}
                error={errors.fullName ? localize(errors.fullName) : ''}
                autoComplete="name"
                placeholder={t('e.g. Asha Patil')}
                maxLength={120}
              />
            ) : null}

            <TextField
              id="email"
              label={t('Email address')}
              type="email"
              value={values.email}
              onChange={(value) => update('email', value)}
              error={errors.email ? localize(errors.email) : ''}
              autoComplete="email"
              placeholder={t('you@example.com')}
              maxLength={254}
              inputMode="email"
            />

            <TextField
              id="password"
              label={t('Password')}
              type={showPassword ? 'text' : 'password'}
              value={values.password}
              onChange={(value) => update('password', value)}
              error={errors.password ? localize(errors.password) : ''}
              hint={mode === 'register' ? t('At least 10 characters, with a letter and a number.') : undefined}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              placeholder={mode === 'signin' ? t('Your password') : t('Create a password')}
              maxLength={128}
            >
              <button
                type="button"
                className="field__input-affix"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? t('Hide password') : t('Show password')}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </TextField>

            <button type="submit" className="btn btn--lg btn--block" disabled={busy}>
              {submitting ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  {t('Please wait…')}
                </>
              ) : (
                <>
                  {mode === 'signin' ? t('Sign in') : t('Create account')}
                  <ArrowRight size={18} aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          {googleClientId ? (
            <>
              <div className="auth-divider">{t('or continue with Google')}</div>
              <GoogleButton clientId={googleClientId} onCredential={handleGoogle} disabled={busy} />
              {googleBusy ? (
                <p className="small muted" role="status">
                  {t('Checking your Google account…')}
                </p>
              ) : null}
            </>
          ) : null}

          <p className="auth-trust">
            <LockKeyhole size={15} aria-hidden="true" />
            {t('Your account details stay private. Photos use temporary storage.')}
          </p>
          <p className="auth-privacy-row">
            <Link className="link-btn" to="/privacy">
              {t('Privacy notice')}
            </Link>
          </p>
        </div>
      </section>
    </div>
  );
}
