// TLS settings of the database connection.
//
// The Aiven CA certificate comes from DB_CA_CERT (the PEM text) or from
// certs/aiven-ca.pem. With DB_SSL_STRICT=true the server certificate must be
// signed by it, and no certificate means no connection. Otherwise the old
// behavior stays: without a certificate the connection is not verified.

import fs from 'fs';
import path from 'path';

export type SslOptions = { rejectUnauthorized: boolean; ca?: string | Buffer };

function readCaFile(): Buffer | null {
  try {
    return fs.readFileSync(path.join(process.cwd(), 'certs', 'aiven-ca.pem'));
  } catch {
    return null;
  }
}

export function buildSslOptions(
  env: Record<string, string | undefined> = process.env,
  caFile: () => Buffer | null = readCaFile,
): SslOptions | undefined {
  const strict = env.DB_SSL_STRICT === 'true';

  if (!strict && env.DB_SSL !== 'true') {
    console.warn('⚠️ Database connection is not verified: TLS is off (DB_SSL is not "true").');
    return undefined;
  }

  // Some dashboards keep the line breaks as the two characters \n
  const ca = env.DB_CA_CERT?.trim() ? env.DB_CA_CERT.replace(/\\n/g, '\n') : caFile();
  if (ca) return { ca, rejectUnauthorized: true };

  if (strict) {
    throw new Error('DB_SSL_STRICT is true but there is no CA certificate. Set DB_CA_CERT.');
  }

  console.warn(
    '⚠️ Database connection is not verified: no CA certificate. Set DB_CA_CERT and DB_SSL_STRICT=true.',
  );
  return { rejectUnauthorized: false };
}
