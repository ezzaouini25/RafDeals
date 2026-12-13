// The one place that opens a connection to the real database, for scripts/audit-content.mjs
// and scripts/db-edit.mjs. The settings come from the environment, which the command line
// fills with `node --env-file=.env.local`. Nothing here prints a host, an account or a password:
// a failed connection is reported by its error code only.

import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';

function sslOptions(env) {
  const strict = env.DB_SSL_STRICT === 'true';
  if (!strict && env.DB_SSL !== 'true') return undefined;
  let ca = env.DB_CA_CERT?.trim() ? env.DB_CA_CERT.replace(/\\n/g, '\n') : null;
  if (!ca) {
    try { ca = fs.readFileSync(path.join(process.cwd(), 'certs', 'aiven-ca.pem')); } catch { ca = null; }
  }
  if (ca) return { ca, rejectUnauthorized: true };
  if (strict) throw new Error('DB_SSL_STRICT is true but there is no CA certificate.');
  return { rejectUnauthorized: false };
}

export async function connect({ readOnly = false, env = process.env } = {}) {
  const missing = ['DB_HOST', 'DB_USER', 'DB_NAME'].filter((name) => !env[name]);
  if (missing.length) throw new Error(`These settings are missing: ${missing.join(', ')}. Run the script with node --env-file=.env.local.`);

  let conn;
  try {
    conn = await mysql.createConnection({
      host: env.DB_HOST,
      port: env.DB_PORT ? parseInt(env.DB_PORT, 10) : 3306,
      user: env.DB_USER,
      password: env.DB_PASSWORD || '',
      database: env.DB_NAME,
      ssl: sslOptions(env),
      connectTimeout: 15000,
      multipleStatements: false,
    });
  } catch (error) {
    throw new Error(`Could not connect to the database (${error?.code || 'error'}).`);
  }
  // The audit can only read: the server itself refuses a write on this connection
  if (readOnly) await conn.query('SET SESSION TRANSACTION READ ONLY');

  return {
    // A statement without values goes through query(): ALTER TABLE is not a prepared statement
    execute: async (sql, params = []) => (params.length ? conn.execute(sql, params) : conn.query(sql)),
    begin: () => conn.beginTransaction(),
    commit: () => conn.commit(),
    rollback: () => conn.rollback(),
    columnsOf: async (table) => {
      const [rows] = await conn.execute(
        'SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
        [table],
      );
      return rows.map((row) => row.name);
    },
    tables: async () => {
      const [rows] = await conn.query('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()');
      return rows.map((row) => row.name);
    },
    close: () => conn.end().catch(() => {}),
  };
}

// An error as a line that is safe to print
export function safeMessage(error) {
  // the server's own text can name the account or the host: keep the code and drop anything quoted
  if (error?.sqlMessage) return `${error.code}: ${String(error.sqlMessage).replace(/'[^']*'/g, "'...'").replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, '[address]').slice(0, 200)}`;
  if (error?.code && /^(ER_|E[A-Z]+)/.test(error.code)) return error.code;
  return String(error?.message ?? 'error').replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, '[address]').slice(0, 2000);
}
