// Rules of the admin session cookie, shared by lib/admin-auth.ts (Node) and
// lib/admin-session-edge.ts (Edge). No Node-only modules here.
//
// Token: "v1." base64url(JSON claims) "." base64url(HMAC-SHA-256 of "v1.<claims>")
// Claims: uid, role, sv (the account's session version; 0 before the roles migration).

export const SESSION_VERSION = 'v1';
export const SESSION_LIFETIME_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface SessionClaims {
  uid: number;
  role: string;
  sv: number;
  iat: number;
  exp: number;
}

// There is no default secret. Without a usable one, nobody can sign in.
export function sessionSecret(): string | null {
  const secret = process.env.SESSION_SECRET ?? '';
  const minimum = process.env.NODE_ENV === 'production' ? 32 : 1;
  if (secret.length >= minimum) return secret;

  console.error(
    'SESSION_SECRET is missing or too short (production needs at least 32 characters). Admin login is refused.',
  );
  return null;
}

// Call this only after the signature was checked
export function readClaims(json: string): SessionClaims | null {
  try {
    const claims = JSON.parse(json);
    const valid =
      Number.isInteger(claims?.uid) &&
      claims.uid > 0 &&
      typeof claims.role === 'string' &&
      Number.isInteger(claims.sv) &&
      claims.sv >= 0 &&
      typeof claims.exp === 'number' &&
      claims.exp > Date.now();
    return valid ? claims : null;
  } catch {
    return null;
  }
}
