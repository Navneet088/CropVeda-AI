import { Router } from 'express';
import { badRequest } from '../errors.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAuth } from '../middleware/auth.js';
import { formatZodError, mandiOverviewQuerySchema } from '../validation.js';
import { toMandiAppError } from '../services/mandi.js';

export function createMandiRouter({ mandi, limiters }) {
  const router = Router();

  router.use('/mandi', requireAuth, limiters.mandi, limiters.budgets.mandi);

  router.get('/mandi/overview', asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!mandi.configured) {
      res.json({ configured: false, items: [] });
      return;
    }
    const parsed = mandiOverviewQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw badRequest(
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message || 'Choose a valid state.',
        formatZodError(parsed.error),
      );
    }
    try {
      const overview = await mandi.getOverview({
        stateId: parsed.data.state,
        date: parsed.data.date ?? null,
      });
      res.json(overview);
    } catch (error) {
      throw toMandiAppError(error, { retryMinutes: mandi.getRetryMinutes?.() ?? null });
    }
  }));

  return router;
}
