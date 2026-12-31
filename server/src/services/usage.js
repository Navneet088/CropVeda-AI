/**
 * PostgreSQL-backed spend counters for paid/CPU-heavy features and login
 * throttling. Counters are keyed by bucket name and UTC day, so limits survive
 * cold starts and are shared by every app instance.
 *
 * If the usage_counters table has not been migrated yet the helper logs once
 * and fails open; production deployments apply schema.sql before start-up.
 */
export function createUsageService({ db, logger }) {
  let tableMissing = false;
  let lastCleanupAt = 0;

  function isMissingTable(error) {
    return error?.code === '42P01';
  }

  function markMissing(error) {
    if (tableMissing) return true;
    if (!isMissingTable(error)) return false;
    tableMissing = true;
    logger?.warn({ err: error?.message }, 'usage_counters table is missing; daily budgets are not enforced');
    return true;
  }

  async function cleanupOldRows() {
    const now = Date.now();
    if (now - lastCleanupAt < 60 * 60 * 1000) return;
    lastCleanupAt = now;
    try {
      await db.query("DELETE FROM usage_counters WHERE day < (CURRENT_DATE - 30)");
    } catch (error) {
      if (!markMissing(error)) {
        logger?.debug({ err: error?.message }, 'usage counter cleanup failed');
      }
    }
  }

  return {
    /**
     * Atomically add one to a bucket if its count is still below limit.
     * Returns { allowed, count, degraded }.
     */
    async increment(bucket, limit = 1_000_000_000) {
      if (tableMissing) return { allowed: true, count: 0, degraded: true };
      try {
        const result = await db.query(
          `INSERT INTO usage_counters (bucket, day, count)
           VALUES ($1, (NOW() AT TIME ZONE 'UTC')::date, 1)
           ON CONFLICT (bucket, day) DO UPDATE
             SET count = usage_counters.count + 1, updated_at = NOW()
             WHERE usage_counters.count < $2
           RETURNING count`,
          [bucket, limit],
        );
        void cleanupOldRows();
        if (result.rows[0]) {
          return { allowed: true, count: Number(result.rows[0].count), degraded: false };
        }
        return { allowed: false, count: limit, degraded: false };
      } catch (error) {
        if (markMissing(error)) return { allowed: true, count: 0, degraded: true };
        throw error;
      }
    },

    async decrement(bucket, floor = 0) {
      if (tableMissing) return;
      try {
        await db.query(
          `UPDATE usage_counters
              SET count = GREATEST(count - 1, $2), updated_at = NOW()
            WHERE bucket = $1 AND day = (NOW() AT TIME ZONE 'UTC')::date`,
          [bucket, floor],
        );
      } catch (error) {
        if (!markMissing(error)) {
          logger?.debug({ err: error?.message }, 'usage counter decrement failed');
        }
      }
    },

    async peek(bucket) {
      if (tableMissing) return 0;
      try {
        const result = await db.query(
          `SELECT count FROM usage_counters
           WHERE bucket = $1 AND day = (NOW() AT TIME ZONE 'UTC')::date`,
          [bucket],
        );
        return Number(result.rows[0]?.count ?? 0);
      } catch (error) {
        if (markMissing(error)) return 0;
        throw error;
      }
    },

    async reset(bucket) {
      if (tableMissing) return;
      try {
        await db.query(
          `DELETE FROM usage_counters
           WHERE bucket = $1 AND day = (NOW() AT TIME ZONE 'UTC')::date`,
          [bucket],
        );
      } catch (error) {
        if (!markMissing(error)) {
          logger?.warn({ err: error?.message }, 'could not reset usage bucket');
        }
      }
    },
  };
}
