import fsp from 'node:fs/promises';
import pg from 'pg';
import { loadConfig } from '../src/config.js';
import { sslConfigFor } from '../src/db.js';

async function main() {
  const config = loadConfig();
  const schema = await fsp.readFile(config.schemaPath, 'utf8');
  const client = new pg.Client({
    connectionString: config.databaseUrl,
    ssl: sslConfigFor(config.databaseUrl, config.databaseCaCert),
    connectionTimeoutMillis: 15000,
    application_name: 'cropveda-setup',
  });

  await client.connect();
  try {
    await client.query(schema);
    const tables = await client.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = ANY($1::text[])
       ORDER BY table_name`,
      [['analyses', 'mandi_price_cache', 'plant_disease_scans', 'user_sessions', 'users', 'weather_daily_history']],
    );
    const names = tables.rows.map((row) => row.table_name);
    for (const required of ['users', 'user_sessions', 'analyses', 'weather_daily_history', 'plant_disease_scans', 'mandi_price_cache']) {
      if (!names.includes(required)) throw new Error(`Table ${required} is missing after setup.`);
    }
    process.stdout.write(`Database ready. Tables: ${names.join(', ')}\n`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  process.stderr.write(`Database setup failed: ${error?.message || error}\n`);
  process.exit(1);
});
