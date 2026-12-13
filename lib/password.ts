// Password hashing with scrypt.
//
// Stored form: scrypt$<N>,<r>,<p>$<salt in base64>$<hash in base64>
// Older rows hold an unsalted SHA-256 in hex. They still work, and login
// replaces them (see app/api/admin/auth/login).

import crypto from 'node:crypto';

const N = 2 ** 15;
const R = 8;
const P = 1;
const SALT_BYTES = 16;
const KEY_BYTES = 64;

function derive(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  // These settings need just over Node's default memory limit of 32 MB
  const options = { N: n, r, p, maxmem: 64 * 1024 * 1024 };
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, KEY_BYTES, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(SALT_BYTES);
  const key = await derive(password, salt, N, R, P);
  return `scrypt$${N},${R},${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

function parseScrypt(stored: string) {
  const match = /^scrypt\$(\d+),(\d+),(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/.exec(stored);
  if (!match) return null;
  const [n, r, p] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const salt = Buffer.from(match[4], 'base64');
  const key = Buffer.from(match[5], 'base64');
  return key.length === KEY_BYTES ? { n, r, p, salt, key } : null;
}

// Every call does one scrypt, also when there is no user or the hash is old,
// so the response time does not show which accounts exist.
export async function verifyPassword(
  password: unknown,
  stored: string | null | undefined,
): Promise<{ ok: boolean; legacy: boolean }> {
  const text = typeof password === 'string' ? password : '';
  const parsed = parseScrypt(stored ?? '');

  if (parsed) {
    try {
      const key = await derive(text, parsed.salt, parsed.n, parsed.r, parsed.p);
      return { ok: text !== '' && crypto.timingSafeEqual(key, parsed.key), legacy: false };
    } catch {
      return { ok: false, legacy: false }; // settings that scrypt refuses
    }
  }

  await derive(text, Buffer.alloc(SALT_BYTES), N, R, P);

  if (!/^[0-9a-f]{64}$/i.test(stored ?? '')) return { ok: false, legacy: false };
  const given = crypto.createHash('sha256').update(text).digest();
  const ok = text !== '' && crypto.timingSafeEqual(given, Buffer.from(stored as string, 'hex'));
  return { ok, legacy: true };
}

// A column that is too short would cut the hash (outside MySQL strict mode)
// and lock the account out, so check before writing one.
export async function passwordColumnFits(
  db: { execute: (sql: string) => Promise<unknown> },
  hash: string,
): Promise<boolean> {
  const [rows] = (await db.execute(
    `SELECT CHARACTER_MAXIMUM_LENGTH AS length FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'password'`,
  )) as [Array<{ length?: number | string | null }>];
  const length = Number(rows[0]?.length);
  return !(length > 0 && length < hash.length);
}
