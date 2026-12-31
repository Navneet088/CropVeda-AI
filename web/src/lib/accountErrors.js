// Friendly, translatable messages for account-security error codes returned by
// the API. The English strings double as i18n keys.
const MESSAGES = {
  GOOGLE_LINK_REQUIRED:
    'This email already has an account with a password. Sign in with your password first, then link Google in Settings.',
  ACCOUNT_CONFLICT: 'This Google account is already linked to a different CropVeda AI account.',
  GOOGLE_EMAIL_MISMATCH: 'Sign in with the Google account that uses this same email address.',
  INVALID_CURRENT_PASSWORD: 'Your current password is incorrect.',
  INVALID_PASSWORD: 'Your password is incorrect.',
  PASSWORD_REQUIRED: 'Enter your password to continue.',
  PASSWORD_NOT_SET: 'This account signs in with Google and has no password yet.',
  LAST_SIGN_IN_METHOD: 'Google is your only sign-in method, so it cannot be removed.',
  RATE_LIMITED: 'Too many attempts. Please wait a few minutes and try again.',
  DAILY_LIMIT_REACHED: 'You have reached today’s limit for this tool. Try again tomorrow.',
  SERVER_BUSY: 'The server is busy right now. Please try again in a few seconds.',
};

export function accountErrorMessage(error, fallback) {
  if (error?.code && MESSAGES[error.code]) return MESSAGES[error.code];
  return error?.message || fallback;
}
