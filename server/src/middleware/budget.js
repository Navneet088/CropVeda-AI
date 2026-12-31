import { AppError } from '../errors.js';

/**
 * Enforce a per-user and a global daily budget for one costly feature.
 * Must run after the session middleware and (for user-keyed limits) after
 * requireAuth, so req.session.userId is present.
 */
export function createBudgetMiddleware({ usage, config, scope, logger }) {
  const limits = config.budgets?.[scope];
  return async function budgetMiddleware(req, _res, next) {
    const userId = req.session?.userId;
    if (!userId || !limits) return next();
    try {
      const userBucket = `${scope}:user:${userId}`;
      const userResult = await usage.increment(userBucket, limits.userPerDay);
      if (!userResult.allowed) {
        return next(new AppError(
          429,
          'DAILY_LIMIT_REACHED',
          'You have reached today\'s limit for this feature. Please try again tomorrow.',
        ));
      }
      const globalResult = await usage.increment(`${scope}:global`, limits.globalPerDay);
      if (!globalResult.allowed) {
        // Give the user's slot back when the shared daily cap is already full.
        await usage.decrement?.(userBucket, 0);
        return next(new AppError(
          429,
          'DAILY_LIMIT_REACHED',
          'The daily capacity for this feature is full. Please try again tomorrow.',
        ));
      }
      return next();
    } catch (error) {
      logger?.warn({ err: error?.message, scope }, 'budget check failed');
      return next(error);
    }
  };
}
