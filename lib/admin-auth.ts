// Signs and reads the admin session cookie. It says who signed in; what that account may do
// is checked against the database by lib/admin-guard.ts.
//
// middleware.ts runs the same token check on the Edge runtime (lib/admin-session-edge.ts).
// Change both if the token format changes.
import crypto from 'crypto';
import { SESSION_LIFETIME_MS, SESSION_VERSION, readClaims, sessionSecret } from '@/lib/session-rules';

export interface AdminSession {
  id: number;
  role: string;
  sv: number;
}

function sign(text: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(text).digest('base64url');
}

// Returns '' when there is no usable SESSION_SECRET
export function createSessionToken(user: { id: number; role: string; sv?: number }): string {
  const secret = sessionSecret();
  if (!secret) return '';

  const iat = Date.now();
  const claims = { uid: user.id, role: user.role, sv: user.sv ?? 0, iat, exp: iat + SESSION_LIFETIME_MS };
  const body = `${SESSION_VERSION}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}`;
  return `${body}.${sign(body, secret)}`;
}

export function verifySessionToken(token: string): AdminSession | null {
  const parts = token ? token.split('.') : [];
  if (parts.length !== 3 || parts[0] !== SESSION_VERSION) return null;

  const secret = sessionSecret();
  if (!secret) return null;

  const expected = Buffer.from(sign(`${parts[0]}.${parts[1]}`, secret));
  const given = Buffer.from(parts[2]);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;

  const claims = readClaims(Buffer.from(parts[1], 'base64url').toString('utf8'));
  return claims ? { id: claims.uid, role: claims.role, sv: claims.sv } : null;
}
