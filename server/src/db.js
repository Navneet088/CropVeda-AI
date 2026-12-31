import pg from 'pg';

const { Pool, types } = pg;

// Return NUMERIC/DECIMAL as JS numbers so health scores serialize cleanly.
types.setTypeParser(1700, (value) => (value === null ? null : Number(value)));

function isLocalHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
}

export function sslConfigFor(databaseUrl, caCert = '') {
  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    return undefined;
  }
  const sslMode = parsed.searchParams.get('sslmode');
  if (sslMode === 'disable' || sslMode === 'allow' || sslMode === 'prefer') return undefined;
  if (sslMode === 'verify-full' || sslMode === 'verify-ca') {
    return caCert ? { rejectUnauthorized: true, ca: caCert } : { rejectUnauthorized: true };
  }
  if (sslMode === 'require') {
    return { rejectUnauthorized: false };
  }
  if (isLocalHost(parsed.hostname)) return undefined;
  return caCert ? { rejectUnauthorized: true, ca: caCert } : { rejectUnauthorized: false };
}

export function createPool(config) {
  const pool = new Pool({
    connectionString: config.databaseUrl,
    ssl: sslConfigFor(config.databaseUrl, config.databaseCaCert),
    max: 10,
    idleTimeoutMillis: 60000,
    connectionTimeoutMillis: 20000,
    keepAlive: true,
    query_timeout: 15000,
    statement_timeout: 15000,
    application_name: 'cropveda-v2',
  });
  pool.on('error', (error) => {
    // Idle client errors should not crash the process.
    process.stderr.write(`[db] idle client error: ${error.message}\n`);
  });
  return pool;
}
