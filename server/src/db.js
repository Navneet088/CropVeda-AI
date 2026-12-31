import pg from 'pg';

const { Pool, types } = pg;

// Return NUMERIC/DECIMAL as JS numbers so health scores serialize cleanly.
types.setTypeParser(1700, (value) => (value === null ? null : Number(value)));

function isLocalHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
}

/**
 * Decide the pg TLS options for a connection string.
 *
 * Remote databases must be verified against DATABASE_CA_CERT. In production
 * (requireVerified) a missing CA or an explicitly unencrypted connection is a
 * hard error instead of silently accepting any certificate. Non-production
 * setups keep a permissive fallback so a developer can connect to a hosted
 * database before downloading its CA certificate.
 */
export function sslConfigFor(databaseUrl, caCert = '', { requireVerified = false } = {}) {
  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    if (requireVerified) throw new Error('DATABASE_URL is not a valid PostgreSQL connection string.');
    return undefined;
  }
  const sslMode = parsed.searchParams.get('sslmode');
  const local = isLocalHost(parsed.hostname);
  const insecure = sslMode === 'disable' || sslMode === 'allow' || sslMode === 'prefer';

  if (insecure) {
    if (requireVerified && !local) {
      throw new Error('DATABASE_URL must require TLS (remove sslmode=disable/allow/prefer) in production.');
    }
    return undefined;
  }
  if (local) {
    if (sslMode === 'verify-full' || sslMode === 'verify-ca' || sslMode === 'require') {
      return caCert ? { rejectUnauthorized: true, ca: caCert } : { rejectUnauthorized: false };
    }
    return undefined;
  }
  if (caCert) {
    return { rejectUnauthorized: true, ca: caCert };
  }
  if (requireVerified) {
    throw new Error('DATABASE_CA_CERT is required to verify the remote database certificate.');
  }
  return { rejectUnauthorized: false };
}

export function createPool(config) {
  const pool = new Pool({
    connectionString: config.databaseUrl,
    ssl: sslConfigFor(config.databaseUrl, config.databaseCaCert, { requireVerified: Boolean(config.isProd) }),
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
