import crypto from 'node:crypto';
import { Router } from 'express';
import { AppError, conflict, unauthorized } from '../errors.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ensureCsrfToken } from '../middleware/csrf.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { googleSchema, loginSchema, profileSchema, registerSchema } from '../validation.js';
import { hashPassword, verifyDummyPassword, verifyPassword } from '../services/passwords.js';
import { USER_COLUMNS, publicUser } from '../services/users.js';

export const SESSION_COOKIE_NAME = 'cropveda.sid';

function sessionRegenerate(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()));
  });
}

function sessionSave(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
}

function sessionDestroy(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy((error) => (error ? reject(error) : resolve()));
  });
}

async function establishSession(req, userId) {
  // Prevent session fixation: issue a fresh session ID and CSRF token on login.
  await sessionRegenerate(req);
  req.session.userId = userId;
  req.session.csrfToken = crypto.randomBytes(32).toString('base64url');
  await sessionSave(req);
  return req.session.csrfToken;
}

export function createAuthRouter({ config, db, logger, verifyGoogle = null, weatherEnabled = null, mandiEnabled = null }) {
  const router = Router();

  router.get('/auth/session', asyncHandler(async (req, res) => {
    const csrfToken = ensureCsrfToken(req);
    let user = null;
    if (req.session.userId) {
      const result = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [req.session.userId]);
      if (result.rows[0]) {
        user = publicUser(result.rows[0]);
      } else {
        delete req.session.userId;
      }
    }
    res.set('Cache-Control', 'no-store');
    res.json({
      user,
      csrfToken,
      googleClientId: config.googleClientId || null,
      config: {
        artifactTtlMinutes: Math.round(config.cache.ttlMs / 60000),
        maxUploadBytes: config.upload.maxBytes,
        weatherEnabled: weatherEnabled ?? Boolean(config.weather?.apiKey),
        mandiEnabled: mandiEnabled ?? Boolean(config.mandi?.apiKey),
      },
    });
  }));

  router.post('/auth/register', validateBody(registerSchema), asyncHandler(async (req, res) => {
    const { fullName, email, password } = req.validated;
    const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows[0]) {
      throw conflict('EMAIL_IN_USE', 'An account with this email already exists. Try signing in instead.');
    }
    const passwordHash = await hashPassword(password);
    let row;
    try {
      const result = await db.query(
        `INSERT INTO users (id, email, password_hash, full_name)
         VALUES ($1, $2, $3, $4)
         RETURNING ${USER_COLUMNS}`,
        [crypto.randomUUID(), email, passwordHash, fullName],
      );
      row = result.rows[0];
    } catch (error) {
      if (error?.code === '23505') {
        throw conflict('EMAIL_IN_USE', 'An account with this email already exists. Try signing in instead.');
      }
      throw error;
    }
    const csrfToken = await establishSession(req, row.id);
    logger.info({ event: 'auth.register', userId: row.id }, 'account registered');
    res.status(201).json({ user: publicUser(row), csrfToken });
  }));

  router.post('/auth/login', validateBody(loginSchema), asyncHandler(async (req, res) => {
    const { email, password } = req.validated;
    const result = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`, [email]);
    const row = result.rows[0];
    let valid = false;
    if (row?.password_hash) {
      valid = await verifyPassword(row.password_hash, password);
    } else {
      await verifyDummyPassword(password);
    }
    if (!row || !valid) {
      logger.info({ event: 'auth.login_failed' }, 'login rejected');
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
    }
    const csrfToken = await establishSession(req, row.id);
    logger.info({ event: 'auth.login', userId: row.id }, 'login succeeded');
    res.json({ user: publicUser(row), csrfToken });
  }));

  router.post('/auth/google', validateBody(googleSchema), asyncHandler(async (req, res) => {
    if (!config.googleClientId) {
      throw new AppError(503, 'GOOGLE_UNAVAILABLE', 'Google sign-in is not configured on this server.');
    }
    const verifier = verifyGoogle || ((credential, clientId) => import('../services/google.js').then((mod) => mod.verifyGoogleCredential(credential, clientId)));
    const profile = await verifier(req.validated.credential, config.googleClientId);

    const bySub = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE google_sub = $1`, [profile.sub]);
    let row = bySub.rows[0] || null;

    if (!row) {
      const byEmail = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`, [profile.email]);
      const existing = byEmail.rows[0];
      if (existing) {
        if (existing.google_sub && existing.google_sub !== profile.sub) {
          throw conflict('ACCOUNT_CONFLICT', 'This email is linked to another sign-in method. Use that method to sign in.');
        }
        const linked = await db.query(
          `UPDATE users
           SET google_sub = $2,
               avatar_url = COALESCE($3, avatar_url),
               full_name = CASE WHEN full_name IS NULL OR full_name = '' THEN $4 ELSE full_name END,
               updated_at = NOW()
           WHERE id = $1
           RETURNING ${USER_COLUMNS}`,
          [existing.id, profile.sub, profile.picture, profile.name || profile.email.split('@')[0]],
        );
        row = linked.rows[0];
      } else {
        try {
          const created = await db.query(
            `INSERT INTO users (id, email, password_hash, full_name, avatar_url, google_sub)
             VALUES ($1, $2, NULL, $3, $4, $5)
             RETURNING ${USER_COLUMNS}`,
            [crypto.randomUUID(), profile.email, profile.name || profile.email.split('@')[0], profile.picture, profile.sub],
          );
          row = created.rows[0];
        } catch (error) {
          if (error?.code !== '23505') throw error;
          const raced = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE google_sub = $1`, [profile.sub]);
          row = raced.rows[0];
          if (!row) throw conflict('ACCOUNT_CONFLICT', 'This email is already registered. Try signing in another way.');
        }
      }
    }

    const csrfToken = await establishSession(req, row.id);
    logger.info({ event: 'auth.google', userId: row.id }, 'google sign-in succeeded');
    res.json({ user: publicUser(row), csrfToken });
  }));

  router.post('/auth/logout', requireAuth, asyncHandler(async (req, res) => {
    const userId = req.session.userId;
    await sessionDestroy(req);
    res.clearCookie(SESSION_COOKIE_NAME, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: config.cookieSecure,
    });
    logger.info({ event: 'auth.logout', userId }, 'logout');
    res.json({ success: true });
  }));

  router.patch('/me', requireAuth, validateBody(profileSchema), asyncHandler(async (req, res) => {
    const data = req.validated;
    const columns = {
      fullName: 'full_name',
      location: 'location',
      farmName: 'farm_name',
      preferredLanguage: 'preferred_language',
    };
    const sets = [];
    const values = [];
    for (const [key, column] of Object.entries(columns)) {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        values.push(data[key]);
        sets.push(`${column} = $${values.length}`);
      }
    }
    values.push(req.session.userId);
    const result = await db.query(
      `UPDATE users SET ${sets.join(', ')}, updated_at = NOW()
       WHERE id = $${values.length}
       RETURNING ${USER_COLUMNS}`,
      values,
    );
    if (!result.rows[0]) throw unauthorized();
    res.json({ user: publicUser(result.rows[0]) });
  }));

  return router;
}
