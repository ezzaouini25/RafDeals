import mysql from 'mysql2/promise';
import { attachDatabasePool } from '@vercel/functions';
import { buildSslOptions } from './db-ssl';

// ✅ Use globalThis so the pool survives Next.js hot-reloads in dev AND
// stays cached across requests in the same Vercel function instance.
const globalForDb = globalThis as unknown as { __mysqlPool?: mysql.Pool };
let pool: mysql.Pool | null = globalForDb.__mysqlPool ?? null;

/**
 * Retrieves the database configuration from secure environment variables.
 */
export function getDbConfig() {
  return {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 3306,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'web_project_db',
  };
}

/**
 * Checks if the necessary database credentials are configured.
 */
export function isDbConfigured(): boolean {
  const config = getDbConfig();

  if (!config.host || !config.user || !config.database) {
    console.log('❌ Missing required DB config:', {
      host: config.host ? '✅' : '❌',
      user: config.user ? '✅' : '❌',
      database: config.database ? '✅' : '❌',
    });
    return false;
  }

  const isPlaceholder =
    config.host === 'your-database-host-or-ip' ||
    config.user === 'your_database_user' ||
    config.database === 'your_database_name' ||
    config.host.trim() === '' ||
    config.user.trim() === '' ||
    config.database.trim() === '';

  return !isPlaceholder;
}

/**
 * Lazily initializes and retrieves the MySQL connection pool.
 */
export function getMysqlPool(): mysql.Pool {
  if (!isDbConfigured()) {
    throw new Error(
      'MySQL Database is not configured. Please define DB_HOST, DB_USER, and DB_NAME in your environment.'
    );
  }

  if (!pool) {
    const config = getDbConfig();
    const ssl = buildSslOptions();

    // No host or account names in the log
    console.log('🔌 Creating the MySQL pool. TLS:', ssl ? (ssl.ca ? 'verified' : 'not verified') : 'off');

    try {
      pool = mysql.createPool({
        host: config.host,
        port: config.port,
        user: config.user,
        password: config.password,
        database: config.database,
        ssl,
        waitForConnections: true,
        connectionLimit: 3,        // per function instance; keeps within the Aiven free tier
        maxIdle: 3,                // keep all 3 warm
        idleTimeout: 60000,        // keep idle connections for 60 s (was 3 s — that was the bug)
        queueLimit: 0,
        enableKeepAlive: true,
        keepAliveInitialDelay: 10000, // start keep-alive probing after 10 s idle
        connectTimeout: 5000,      // an Aiven cold start can take about 5 s; cached pages keep their last good copy
      });

      // ✅ Pass the RAW pool, not the promise wrapper.
      try {
        attachDatabasePool((pool as any).pool || pool);
        console.log('✅ attachDatabasePool registered');
      } catch (attachErr: any) {
        console.warn(
          '⚠️ attachDatabasePool skipped:',
          attachErr?.message || attachErr
        );
      }

      // ✅ Persist across Next.js hot-reloads and Vercel function reuse
      globalForDb.__mysqlPool = pool;

      console.log('✅ MySQL connection pool initialized successfully!');
    } catch (error) {
      console.error('❌ Failed to initialize MySQL connection pool:', error);
      throw error;
    }
  }

  return pool;
}