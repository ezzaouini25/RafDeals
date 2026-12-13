// Edge-runtime check of the admin_session cookie, for middleware.ts.
//
// middleware.ts runs on the Edge runtime, which has no Node "crypto" module, so
// lib/admin-auth.ts cannot be imported there. This checks the same token with
// Web Crypto. The token rules are in lib/session-rules.ts.

import { SESSION_VERSION, readClaims, sessionSecret, type SessionClaims } from '@/lib/session-rules';

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

export const hasValidAdminSession = async (token: string | undefined) => (await readAdminSession(token)) !== null;

export async function readAdminSession(token: string | undefined): Promise<SessionClaims | null> {
  const parts = token?.split('.');
  if (!parts || parts.length !== 3 || parts[0] !== SESSION_VERSION) return null;

  const secret = sessionSecret();
  const claims = fromBase64Url(parts[1]);
  const signature = fromBase64Url(parts[2]);
  // 43 characters = the 32 bytes of SHA-256
  if (!secret || !claims || !signature || parts[2].length !== 43) return null;

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    if (!(await crypto.subtle.verify('HMAC', key, signature, signed))) return null;

    return readClaims(new TextDecoder().decode(claims));
  } catch {
    return null;
  }
}
