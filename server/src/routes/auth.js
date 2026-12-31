import crypto from 'node:crypto';
import { Router } from 'express';
import { AppError, conflict, unauthorized } from '../errors.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ensureCsrfToken, issueAnonymousCsrfToken } from '../middleware/csrf.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  changePasswordSchema,
  deleteAccountSchema,
  googleSchema,
  loginSchema,
  profileSchema,
  registerSchema,
} from '../validation.js';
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
    if (!req.session || typeof req.session.destroy !== 'function') {
      resolve();
      return;
    }
    req.session.destroy((error) => (error ? reject(error) : resolve()));
  });
}

async function establishSession(req, userId) {
  // Prevent session fixation: issue a fresh session ID and CSRF token on login.
  await sessionRegenerate(req);
  req.session.userId = userId;
  req.session.csrfToken = crypto.randomBytes(32).toString('base64url');
  req.session.createdAt = Date.now();
  await sessionSave(req);
  return req.session.csrfToken;
}

function clearSessionCookie(res, config) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
  });
}

function iso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function createAuthRouter({
  config,
  db,
  cache = null,
  logger,
  usage = null,
  verifyGoogle = null,
  weatherEnabled = null,
  mandiEnabled = null,
}) {
  const router = Router();

  async function verifyGoogleCredential(credential) {
    if (!config.googleClientId) {
      throw new AppError(503, 'GOOGLE_UNAVAILABLE', 'Google sign-in is not configured on this server.');
    }
    const verifier = verifyGoogle || ((token, clientId) => import('../services/google.js').then((mod) => mod.verifyGoogleCredential(token, clientId)));
    return verifier(credential, config.googleClientId);
  }

  function loginFailureBucket(email) {
    const windowMs = config.loginFailureWindowMs || 15 * 60 * 1000;
    const slot = Math.floor(Date.now() / windowMs);
    const digest = crypto.createHash('sha256').update(email).digest('base64url').slice(0, 22);
    return `login_fail:${slot}:${digest}`;
  }

  router.get('/auth/session', asyncHandler(async (req, res) => {
    let user = null;
    let csrfToken = null;
    if (req.session?.userId) {
      const result = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [req.session.userId]);
      if (result.rows[0]) {
        user = publicUser(result.rows[0]);
        csrfToken = ensureCsrfToken(req);
      } else {
        // Account was removed while the session still existed.
        await sessionDestroy(req).catch(() => {});
        clearSessionCookie(res, config);
      }
    }
    // Signed-out visitors get a stateless, short-lived token so the session
    // store never receives a row just for opening the app.
    if (!csrfToken) csrfToken = issueAnonymousCsrfToken(config.sessionSecret);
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
    const failBucket = loginFailureBucket(email);
    const recentFailures = usage ? await usage.peek(failBucket) : 0;
    if (usage && recentFailures >= config.loginFailureLimit) {
      logger.info({ event: 'auth.login_throttled' }, 'login throttled');
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Too many failed sign-in attempts. Please wait a few minutes before trying again.',
      );
    }

    const result = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`, [email]);
    const row = result.rows[0];
    let valid = false;
    if (row?.password_hash) {
      valid = await verifyPassword(row.password_hash, password);
    } else {
      await verifyDummyPassword(password);
    }
    if (!row || !valid) {
      if (usage) {
        await usage.increment(failBucket, config.loginFailureLimit).catch(() => {});
      }
      logger.info({ event: 'auth.login_failed' }, 'login rejected');
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
    }
    if (usage && recentFailures > 0) await usage.reset(failBucket);
    const csrfToken = await establishSession(req, row.id);
    logger.info({ event: 'auth.login', userId: row.id }, 'login succeeded');
    res.json({ user: publicUser(row), csrfToken });
  }));

  router.post('/auth/google', validateBody(googleSchema), asyncHandler(async (req, res) => {
    const profile = await verifyGoogleCredential(req.validated.credential);

    const bySub = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE google_sub = $1`, [profile.sub]);
    let row = bySub.rows[0] || null;

    if (!row) {
      const byEmail = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`, [profile.email]);
      const existing = byEmail.rows[0];
      if (existing) {
        // Never attach a Google identity to an existing password account from
        // an unauthenticated request: that would let a Google account with the
        // same (unverified at signup) email take over the local account.
        if (existing.google_sub && existing.google_sub !== profile.sub) {
          throw conflict('ACCOUNT_CONFLICT', 'This email is linked to another sign-in method. Use that method to sign in.');
        }
        if (existing.google_sub === profile.sub) {
          row = existing;
        } else {
          throw conflict(
            'GOOGLE_LINK_REQUIRED',
            'An account with this email already exists. Sign in with your password, then link Google from Settings.',
          );
        }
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
    clearSessionCookie(res, config);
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

  // -------------------------------------------------------------------------
  // Password, sign-in methods, export and account deletion
  // -------------------------------------------------------------------------

  router.post('/me/password', requireAuth, validateBody(changePasswordSchema), asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.validated;
    const result = await db.query('SELECT password_hash FROM users WHERE id = $1', [req.session.userId]);
    const row = result.rows[0];
    if (!row) throw unauthorized();
    if (!row.password_hash) {
      throw conflict('PASSWORD_NOT_SET', 'This account signs in with Google and has no password to change.');
    }
    const valid = await verifyPassword(row.password_hash, currentPassword);
    if (!valid) {
      throw new AppError(401, 'INVALID_CURRENT_PASSWORD', 'Your current password is incorrect.');
    }
    const passwordHash = await hashPassword(newPassword);
    const oldSid = req.sessionID;
    await db.query('UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1', [req.session.userId, passwordHash]);
    // Sign out every other browser that was using this account.
    await db.query("DELETE FROM user_sessions WHERE sess->>'userId' = $1 AND sid <> $2", [req.session.userId, oldSid]);
    const csrfToken = await establishSession(req, req.session.userId);
    logger.info({ event: 'auth.password_changed', userId: req.session.userId }, 'password changed');
    res.json({ success: true, csrfToken });
  }));

  router.post('/me/link-google', requireAuth, validateBody(googleSchema), asyncHandler(async (req, res) => {
    const profile = await verifyGoogleCredential(req.validated.credential);
    const current = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [req.session.userId]);
    const user = current.rows[0];
    if (!user) throw unauthorized();
    if (user.email.toLowerCase() !== profile.email) {
      throw conflict('GOOGLE_EMAIL_MISMATCH', 'The Google account email does not match the email on this account.');
    }
    if (user.google_sub && user.google_sub !== profile.sub) {
      throw conflict('ACCOUNT_CONFLICT', 'Another Google account is already linked to this email.');
    }
    const taken = await db.query(
      'SELECT id FROM users WHERE google_sub = $1 AND id <> $2',
      [profile.sub, user.id],
    );
    if (taken.rows[0]) {
      throw conflict('ACCOUNT_CONFLICT', 'This Google account is already linked to a different CropVeda AI account.');
    }
    const linked = await db.query(
      `UPDATE users
       SET google_sub = $2,
           avatar_url = COALESCE($3, avatar_url),
           updated_at = NOW()
       WHERE id = $1
       RETURNING ${USER_COLUMNS}`,
      [user.id, profile.sub, profile.picture],
    );
    logger.info({ event: 'auth.google_linked', userId: user.id }, 'google account linked');
    res.json({ user: publicUser(linked.rows[0]) });
  }));

  router.delete('/me/link-google', requireAuth, asyncHandler(async (req, res) => {
    const current = await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [req.session.userId]);
    const user = current.rows[0];
    if (!user) throw unauthorized();
    if (!user.password_hash) {
      throw conflict('LAST_SIGN_IN_METHOD', 'Set a password before removing Google sign-in.');
    }
    if (!user.google_sub) {
      res.json({ user: publicUser(user) });
      return;
    }
    const updated = await db.query(
      `UPDATE users SET google_sub = NULL, updated_at = NOW() WHERE id = $1 RETURNING ${USER_COLUMNS}`,
      [user.id],
    );
    logger.info({ event: 'auth.google_unlinked', userId: user.id }, 'google account unlinked');
    res.json({ user: publicUser(updated.rows[0]) });
  }));

  router.get('/me/export', requireAuth, asyncHandler(async (req, res) => {
    const userId = req.session.userId;
    const [userResult, analysesResult, scansResult, weatherResult] = await Promise.all([
      db.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [userId]),
      db.query(
        `SELECT id, status, soil_result, soil_explanation, crop_inputs, crop_result, crop_explanation,
                fertilizer_inputs, fertilizer_result, fertilizer_explanation, health_score, health_status,
                created_at, updated_at, completed_at
         FROM analyses WHERE user_id = $1 ORDER BY created_at ASC`,
        [userId],
      ),
      db.query(
        `SELECT id, label, crop, condition, healthy, confidence, predictions, explanation, created_at, updated_at
         FROM plant_disease_scans WHERE user_id = $1 ORDER BY created_at ASC`,
        [userId],
      ),
      db.query(
        `SELECT location_key, observed_date::text AS observed_date, location_name, latitude, longitude,
                min_temp_c, max_temp_c, avg_humidity, precipitation_mm, max_wind_kmh, max_uv,
                max_precip_probability, condition_type, condition_text, sunrise, sunset, source,
                recorded_at, updated_at
         FROM weather_daily_history WHERE user_id = $1 ORDER BY observed_date ASC`,
        [userId],
      ),
    ]);
    if (!userResult.rows[0]) throw unauthorized();
    const payload = {
      exportedAt: new Date().toISOString(),
      account: publicUser(userResult.rows[0]),
      analyses: analysesResult.rows.map((row) => ({
        id: row.id,
        status: row.status,
        soil: { result: row.soil_result, explanation: row.soil_explanation },
        crop: { inputs: row.crop_inputs, result: row.crop_result, explanation: row.crop_explanation },
        fertilizer: { inputs: row.fertilizer_inputs, result: row.fertilizer_result, explanation: row.fertilizer_explanation },
        health: { score: row.health_score, status: row.health_status },
        createdAt: iso(row.created_at),
        updatedAt: iso(row.updated_at),
        completedAt: iso(row.completed_at),
      })),
      plantScans: scansResult.rows.map((row) => ({
        id: row.id,
        label: row.label,
        crop: row.crop,
        condition: row.condition,
        healthy: row.healthy,
        confidence: row.confidence,
        predictions: row.predictions,
        explanation: row.explanation,
        createdAt: iso(row.created_at),
        updatedAt: iso(row.updated_at),
      })),
      weatherHistory: weatherResult.rows.map((row) => ({
        ...row,
        sunrise: iso(row.sunrise),
        sunset: iso(row.sunset),
        recordedAt: iso(row.recorded_at),
        updatedAt: iso(row.updated_at),
      })),
    };
    logger.info({ event: 'auth.data_export', userId }, 'account data exported');
    res.set('Cache-Control', 'no-store');
    res.setHeader('Content-Disposition', 'attachment; filename="cropveda-my-data.json"');
    res.json(payload);
  }));

  router.delete('/me', requireAuth, validateBody(deleteAccountSchema), asyncHandler(async (req, res) => {
    const userId = req.session.userId;
    const current = await db.query('SELECT password_hash, email FROM users WHERE id = $1', [userId]);
    const user = current.rows[0];
    if (!user) throw unauthorized();
    if (user.password_hash) {
      const password = req.validated.password;
      if (typeof password !== 'string' || !password) {
        throw new AppError(400, 'PASSWORD_REQUIRED', 'Enter your password to delete your account.', {
          fields: { password: 'Enter your password.' },
        });
      }
      const valid = await verifyPassword(user.password_hash, password);
      if (!valid) {
        throw new AppError(401, 'INVALID_PASSWORD', 'Your password is incorrect.');
      }
    }
    const artifactRows = await db.query(
      `SELECT id FROM analyses WHERE user_id = $1
       UNION ALL
       SELECT id FROM plant_disease_scans WHERE user_id = $1`,
      [userId],
    );
    // Deleting the user cascades to analyses, plant scans and weather history.
    await db.query('DELETE FROM users WHERE id = $1', [userId]);
    await db.query("DELETE FROM user_sessions WHERE sess->>'userId' = $1", [userId]);
    if (usage) {
      const emailDigest = crypto.createHash('sha256').update(user.email || '').digest('base64url').slice(0, 22);
      await db.query(
        "DELETE FROM usage_counters WHERE bucket LIKE $1 OR bucket LIKE $2",
        [`%:user:${userId}`, `login_fail:%:${emailDigest}`],
      ).catch(() => {});
    }
    await sessionDestroy(req).catch(() => {});
    clearSessionCookie(res, config);
    if (cache) {
      await Promise.all(artifactRows.rows.map((row) => cache.remove(row.id).catch(() => {})));
    }
    logger.info({ event: 'auth.account_deleted', userId }, 'account deleted');
    res.json({ success: true });
  }));

  return router;
}
