// Run: node --test scripts/tests/session.test.mjs
//
// The admin session cookie (SEC-06): no default secret, and a signed token that
// the API routes (Node) and middleware.ts (Edge) read the same way.
// The database here is a fake.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { afterEach, beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

const { NextRequest } = createRequire(path.join(root, 'package.json'))('next/server');

const SECRET = 'a-test-secret-that-is-long-enough-0123456789';
const SHORT = 'only-31-characters-long-secret!';
const OLD_DEFAULT = 'change-this-to-a-secure-secret-key';
const USER = { id: 7, name: 'T', username: 't', email: 't@example.invalid', picture: null, role: 'editor' };

let cookie = null;
let lookups = 0;
let account = null; // the user row the server reads on every request
const fakes = {
  'next/headers': { cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined) }) },
  '@/lib/db': { __esModule: true, default: { execute: async () => [account ? [{ ...account }] : []] } },
  '@/lib/admin-db': {
    dbGetUserByIdentifier: async () => {
      lookups++;
      const password = crypto.createHash('sha256').update('right-password').digest('hex');
      return { ...USER, password, is_active: 1, is_blocked: 0 };
    },
  },
};

const auth = loadTs('lib/admin-auth.ts', fakes);
const { requirePermission } = loadTs('lib/admin-guard.ts', fakes);
const { hasValidAdminSession } = loadTs('lib/admin-session-edge.ts', fakes);
const { POST: login } = loadTs('app/api/admin/auth/login/route.ts', fakes);

let logged = [];
const real = { error: console.error, warn: console.warn, log: console.log, now: Date.now };
beforeEach(() => {
  process.env.NODE_ENV = 'production';
  process.env.SESSION_SECRET = SECRET;
  cookie = null;
  lookups = 0;
  account = { id: 7, username: 't', role: 'editor', is_active: 1, is_blocked: 0 };
  logged = [];
  console.error = console.warn = console.log = (...args) => logged.push(args.join(' '));
});
afterEach(() => {
  Object.assign(console, { error: real.error, warn: real.warn, log: real.log });
  Date.now = real.now;
  delete process.env.NODE_ENV;
  delete process.env.SESSION_SECRET;
});

const b64 = (value) => Buffer.from(value).toString('base64url');

function forge(claims, secret = SECRET) {
  const body = `v1.${b64(JSON.stringify(claims))}`;
  return `${body}.${crypto.createHmac('sha256', secret).update(body).digest('base64url')}`;
}

// The token format used before this change
function oldToken(secret) {
  const key = crypto.createHash('sha256').update(secret).digest();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  const text = JSON.stringify({ user: { ...USER, role: 'admin' }, exp: Date.now() + 60_000 });
  return `${iv.toString('hex')}:${cipher.update(text, 'utf8', 'hex')}${cipher.final('hex')}`;
}

async function accepted(token) {
  cookie = token;
  const api = await requirePermission('content.read');
  const edge = await hasValidAdminSession(token);
  assert.equal(edge, api.ok, 'middleware and API routes must agree');
  return api.ok;
}

const claims = (extra = {}) => ({ uid: 7, role: 'editor', sv: 0, iat: Date.now(), exp: Date.now() + 60_000, ...extra });

const signIn = (password) =>
  login(
    new NextRequest('https://example.invalid/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier: 't', password }),
    }),
  );

test('a token made at login is accepted, and says only who and which role', async () => {
  const token = auth.createSessionToken(USER);
  assert.equal(await accepted(token), true);
  assert.deepEqual(auth.verifySessionToken(token), { id: 7, role: 'editor', sv: 0 });

  const [version, payload] = token.split('.');
  assert.equal(version, 'v1');
  const stored = JSON.parse(Buffer.from(payload, 'base64url').toString());
  assert.deepEqual(Object.keys(stored).sort(), ['exp', 'iat', 'role', 'sv', 'uid']);
  assert.equal(stored.exp - stored.iat, 24 * 60 * 60 * 1000);
});

test('an editor does not pass an owner-only check', async () => {
  cookie = auth.createSessionToken(USER);
  const result = await requirePermission('site.manage');
  assert.equal(result.ok, false);
  assert.equal(result.response.status, 403);
  assert.deepEqual(await result.response.json(), { error: 'Forbidden' });
});

test('the account is read on every request: disabled, deleted or changed ends the session', async () => {
  const status = async () => (await requirePermission('content.read')).response?.status ?? 200;
  const row = { ...account };
  cookie = auth.createSessionToken(USER);
  assert.equal(await status(), 200);
  for (const [name, change] of [['disabled', { is_active: 0 }], ['blocked', { is_blocked: 1 }], ['new role', { role: 'admin' }]]) {
    account = { ...row, ...change };
    assert.equal(await status(), 401, name);
  }
  account = null;
  assert.equal(await status(), 401, 'deleted');
});

test('after the roles migration the session version must match', async () => {
  const status = async (sv) => {
    cookie = auth.createSessionToken({ id: 7, role: 'editor', sv });
    return (await requirePermission('content.read')).response?.status ?? 200;
  };
  account = { ...account, session_version: 3, must_change_password: 0 };
  assert.equal(await status(3), 200);
  assert.equal(await status(2), 401, 'raised by a password reset, a role change or disabling');
  assert.equal(await status(0), 401, 'a cookie from before the migration');
  account = { ...account, must_change_password: 1 };
  assert.equal(await status(3), 403, 'a first password opens nothing else');
  assert.equal((await requirePermission('account.own')).ok, true);
});

test('a session lasts 24 hours', async () => {
  const token = auth.createSessionToken(USER);
  const start = real.now();
  Date.now = () => start + 23 * 60 * 60 * 1000;
  assert.equal(await accepted(token), true);
  Date.now = () => start + 24 * 60 * 60 * 1000 + 1000;
  assert.equal(await accepted(token), false);
});

test('forged, changed and expired tokens are refused', async () => {
  const good = forge(claims());
  assert.equal(await accepted(good), true, 'the helper must build a valid token');

  const [version, , signature] = good.split('.');
  const bad = {
    'role changed, old signature': `${version}.${b64(JSON.stringify(claims({ role: 'admin' })))}.${signature}`,
    'signed with another secret': forge(claims(), 'another-secret-that-is-also-long-enough-x'),
    'no signature': good.split('.').slice(0, 2).join('.'),
    'empty signature': `${good.split('.').slice(0, 2).join('.')}.`,
    'cut signature': good.slice(0, -2),
    'extra part': `${good}.x`,
    'unknown version': good.replace(/^v1/, 'v2'),
    expired: forge(claims({ exp: Date.now() - 1000 })),
    'no expiry': forge({ uid: 7, role: 'editor', sv: 0 }),
    'no user id': forge(claims({ uid: undefined })),
    'text user id': forge(claims({ uid: '7' })),
    'no session version': forge(claims({ sv: undefined })),
    'negative session version': forge(claims({ sv: -1 })),
    'no role': forge(claims({ role: undefined })),
    'old format': oldToken(SECRET),
    'plain text': 'admin',
  };
  for (const [name, token] of Object.entries(bad)) {
    assert.equal(await accepted(token), false, name);
  }
});

test('there is no built-in default secret', async () => {
  for (const mode of ['production', 'development']) {
    process.env.NODE_ENV = mode;
    delete process.env.SESSION_SECRET;
    assert.equal(auth.createSessionToken(USER), '', mode);
    assert.equal(await accepted(oldToken(OLD_DEFAULT)), false, mode);
    assert.equal(await accepted(forge(claims(), OLD_DEFAULT)), false, mode);
  }
});

for (const [name, value] of [['missing', undefined], ['shorter than 32 characters', SHORT]]) {
  test(`production with SESSION_SECRET ${name}: everything is refused and logged`, async () => {
    if (value === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = value;

    assert.equal(auth.createSessionToken(USER), '');
    assert.equal(await accepted(forge(claims(), value ?? OLD_DEFAULT)), false);

    // A right and a wrong password must look the same, or the login would still test passwords
    const right = await signIn('right-password');
    const wrong = await signIn('wrong-password');
    assert.equal(right.status, 500);
    assert.equal(wrong.status, 500);
    assert.equal(right.headers.get('set-cookie'), null);
    assert.deepEqual(await right.json(), await wrong.json());
    assert.equal(lookups, 0);

    const text = logged.join('\n');
    assert.match(text, /SESSION_SECRET/);
    if (value) assert.ok(!text.includes(value), 'the log must not print the value');
  });
}

test('outside production a short secret still works, for local use', async () => {
  process.env.NODE_ENV = 'development';
  process.env.SESSION_SECRET = 'short-local-secret';
  assert.equal(await accepted(auth.createSessionToken(USER)), true);
});

test('login sets the cookie with the same flags as before', async () => {
  const response = await signIn('right-password');
  assert.equal(response.status, 200);
  const header = response.headers.get('set-cookie');
  assert.match(header, /^admin_session=v1\./);
  for (const flag of [/HttpOnly/i, /Secure/i, /SameSite=lax/i, /Path=\//i, /Max-Age=86400/i]) {
    assert.match(header, flag);
  }
});
