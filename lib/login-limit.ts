// Login lockout: 5 failures in 15 minutes lock the address and the username
// for 15 minutes.
//
// The counts live in the memory of one server instance. On serverless hosting
// there can be several instances, and a new one starts empty, so this is only a
// soft limit. The real protection is a Cloudflare rate-limit rule on
// /api/admin/auth/login.
//
// Anyone who knows a username can lock it for 15 minutes by failing on purpose.

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;
const MAX_KEYS = 10_000;

interface Entry {
  attempts: number[];
  lockedUntil: number;
}

export type LoginAttempt =
  | { allowed: false; retryAfter: number } // seconds
  | { allowed: true; failed: () => void; succeeded: () => void; cancelled: () => void };

export function createLoginLimiter() {
  const entries = new Map<string, Entry>();

  function current(key: string, now: number): Entry {
    let entry = entries.get(key);
    if (!entry || (entry.lockedUntil && entry.lockedUntil <= now)) {
      if (entries.size >= MAX_KEYS) entries.delete(entries.keys().next().value!);
      entry = { attempts: [], lockedUntil: 0 };
      entries.set(key, entry);
    }
    entry.attempts = entry.attempts.filter((time) => now - time < WINDOW_MS);
    return entry;
  }

  return function start(ip: string, identifier: string): LoginAttempt {
    const now = Date.now();
    const userKey = `user:${identifier.trim().toLowerCase().slice(0, 200)}`;
    // Without an address, all visitors would share one count
    const keys = ip === 'unknown' ? [userKey] : [userKey, `ip:${ip}`];
    const found = keys.map((key) => current(key, now));

    const wait = Math.max(
      ...found.map((entry) => {
        if (entry.lockedUntil > now) return entry.lockedUntil - now;
        return entry.attempts.length >= MAX_FAILURES ? LOCK_MS : 0;
      }),
    );
    if (wait > 0) return { allowed: false, retryAfter: Math.ceil(wait / 1000) };

    // Count the attempt now, so that many requests at once cannot all get through
    found.forEach((entry) => entry.attempts.push(now));
    const takeBack = (entry: Entry) => {
      const index = entry.attempts.indexOf(now);
      if (index !== -1) entry.attempts.splice(index, 1);
    };

    return {
      allowed: true,
      failed: () => {
        for (const entry of found) {
          if (entry.attempts.length >= MAX_FAILURES) entry.lockedUntil = Date.now() + LOCK_MS;
        }
      },
      succeeded: () => {
        entries.delete(userKey);
        found.slice(1).forEach(takeBack); // the address keeps its earlier failures
      },
      cancelled: () => found.forEach(takeBack),
    };
  };
}
