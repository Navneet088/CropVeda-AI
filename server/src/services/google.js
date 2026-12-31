import { OAuth2Client } from 'google-auth-library';
import { AppError, serviceUnavailable } from '../errors.js';

export async function verifyGoogleCredential(credential, clientId) {
  if (!clientId) {
    throw serviceUnavailable('GOOGLE_UNAVAILABLE', 'Google sign-in is not configured on this server.');
  }
  const client = new OAuth2Client(clientId);
  try {
    const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      throw new Error('Google account email is not verified.');
    }
    return {
      sub: String(payload.sub),
      email: payload.email.toLowerCase(),
      name: typeof payload.name === 'string' ? payload.name : '',
      picture: typeof payload.picture === 'string' ? payload.picture : null,
    };
  } catch {
    throw new AppError(401, 'GOOGLE_TOKEN_INVALID', 'Google sign-in could not be verified. Please try again.');
  }
}
