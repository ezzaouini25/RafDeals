// Run: node --test scripts/tests/password.test.mjs
//
// Passwords are stored with scrypt, and old SHA-256 hashes still work and are
// upgraded at login (SEC-05). The database here is a fake.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { afterEach, beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

const { NextRequest } = createRequire(path.join(root, 'package.json'))('next/server');

process.env.SESSION_SECRET = 'password-test-secret';

const PASSWORD = 'right-password';
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const SCRYPT = /^scrypt\$32768,8,1\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{86}==$/;

let db;
let cookie = null;
let scryptCalls = 0;

const pool = {
  execute: async (sql, params = []) => {
    db.queries.push({ sql, params });
    if (sql.includes('information_schema')) return [[{ length: db.columnLength }]];
    if (sql.includes('(username = ? OR email = ?)')) {
      return [params[0] === db.user.username ? [{ ...db.user }] : []];
    }
    if (/^\s*SELECT id FROM users/.test(sql)) return [[]]; // username and email are free
    if (sql === 'SELECT * FROM users WHERE id = ? LIMIT 1') return [[{ ...db.user, id: params[0] }]];
    if (/^\s*SELECT/.test(sql)) return [[{ ...db.user }]];
    if (/^\s*(UPDATE|INSERT)/.test(sql)) {
      if (db.failWrites) throw Object.assign(new Error(`Data too long: ${params[0]}`), { code: 'ER_DATA_TOO_LONG' });
      const hash = params.find((value) => typeof value === 'string' && value.startsWith('scrypt$'));
      if (hash) db.user.password = hash;
      return [{ insertId: 2, affectedRows: 1 }];
    }
    throw new Error(`Unexpected query: ${sql}`);
  },
};

const fakes = {
  'node:crypto': {
    ...crypto,
    scrypt: (...args) => {
      scryptCalls++;
      return crypto.scrypt(...args);
    },
  },
  'next/cache': { revalidatePath: () => {}, revalidateTag: () => {} },
  'next/headers': { cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined) }) },
  '@vercel/blob': { put: async () => ({ url: '' }), del: async () => {} },
  '@/lib/mysql': { isDbConfigured: () => true, getMysqlPool: () => pool },
  '@/lib/db': { __esModule: true, default: pool },
};

const { hashPassword, verifyPassword } = loadTs('lib/password.ts', fakes);
const { POST: login } = loadTs('app/api/admin/auth/login/route.ts', fakes);
const users = loadTs('app/api/admin/users/route.ts', fakes);
const settings = loadTs('app/api/admin/settings/route.ts', fakes);
const { createSessionToken } = loadTs('lib/admin-auth.ts', fakes);

let logged = [];
const real = { error: console.error, warn: console.warn, log: console.log };
beforeEach(() => {
  db = {
    user: { id: 7, name: 'T', username: 'tester', email: 't@example.invalid', role: 'admin',
      picture: null, is_active: 1, is_blocked: 0, password: sha256(PASSWORD) },
    columnLength: 255,
    failWrites: false,
    queries: [],
  };
  cookie = createSessionToken({ id: 7, role: 'admin' });
  logged = [];
  console.error = console.warn = console.log = (...args) => logged.push(args.map(String).join(' '));
});
afterEach(() => Object.assign(console, real));

const writes = () => db.queries.filter((q) => /^\s*(UPDATE|INSERT)/.test(q.sql));

const signIn = (password, identifier = 'tester') =>
  login(
    new NextRequest('http://localhost/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),
  );

const json = (method, body) =>
  new NextRequest('http://localhost/api/admin/users', { method, body: JSON.stringify(body) });

function changeOwnPassword(currentPassword, newPassword) {
  const body = new FormData();
  body.append('currentPassword', currentPassword);
  body.append('newPassword', newPassword);
  return settings.PUT(new NextRequest('http://localhost/api/admin/settings', { method: 'PUT', body }));
}

test('a new hash is salted scrypt and only the right password matches', async () => {
  const first = await hashPassword(PASSWORD);
  const second = await hashPassword(PASSWORD);
  assert.match(first, SCRYPT);
  assert.notEqual(first, second);
  assert.deepEqual(await verifyPassword(PASSWORD, first), { ok: true, legacy: false });
  assert.deepEqual(await verifyPassword('wrong', first), { ok: false, legacy: false });
  assert.deepEqual(await verifyPassword(PASSWORD, sha256(PASSWORD)), { ok: true, legacy: true });
  for (const stored of ['', null, undefined, 'x', 'scrypt$', 'scrypt$1,1,1$a$b', `scrypt$${2 ** 30},8,1$YWI=$YWI=`]) {
    assert.equal((await verifyPassword(PASSWORD, stored)).ok, false, String(stored));
  }
});

test('login with an old hash works and stores a scrypt hash, which then works too', async () => {
  const old = db.user.password;
  assert.equal((await signIn(PASSWORD)).status, 200);
  assert.match(db.user.password, SCRYPT);
  assert.deepEqual(writes()[0].params, [db.user.password, 7, old]);

  db.queries = [];
  assert.equal((await signIn(PASSWORD)).status, 200);
  assert.equal(writes().length, 0, 'a scrypt hash is not written again');
  assert.equal((await signIn('wrong')).status, 401);
});

test('a wrong password and an unknown user get the same answer, after the same work', async () => {
  const answers = [];
  const attempts = [
    ['wrong password, old hash', () => signIn('wrong')],
    ['unknown user', () => signIn(PASSWORD, 'nobody')],
    ['wrong password, scrypt hash', async () => {
      db.user.password = await hashPassword(PASSWORD);
      scryptCalls = 0;
      return signIn('wrong');
    }],
  ];
  for (const [name, attempt] of attempts) {
    scryptCalls = 0;
    const response = await attempt();
    assert.equal(scryptCalls, 1, name);
    answers.push({ status: response.status, body: await response.json() });
  }
  assert.deepEqual(answers[0], { status: 401, body: { error: 'Invalid credentials' } });
  assert.deepEqual(answers[1], answers[0]);
  assert.deepEqual(answers[2], answers[0]);
  assert.equal(writes().length, 0);
});

test('only the right password learns that an account is blocked or inactive', async () => {
  for (const [field, value, status] of [['is_blocked', 1, 'blocked'], ['is_active', 0, 'inactive']]) {
    db.user = { ...db.user, is_active: 1, is_blocked: 0, [field]: value };
    assert.equal((await signIn('wrong')).status, 401);
    const response = await signIn(PASSWORD);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).status, status);
  }
});

test('if the hash cannot be updated, login still works and the log has no secret', async () => {
  db.failWrites = true;
  const response = await signIn(PASSWORD);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('set-cookie'), /^admin_session=/);
  const text = logged.join('\n');
  assert.match(text, /not upgraded/);
  for (const secret of [PASSWORD, sha256(PASSWORD), 'scrypt$']) {
    assert.ok(!text.includes(secret), 'secret in the log');
  }
});

test('a column that is too short for the new hash is left alone', async () => {
  db.columnLength = 64;
  assert.equal((await signIn(PASSWORD)).status, 200);
  assert.equal(writes().length, 0);
  assert.equal(db.user.password, sha256(PASSWORD));
  assert.match(logged.join('\n'), /too short/);

  const created = await users.POST(json('POST', { username: 'new', email: 'n@example.invalid', password: 'twelve-chars' }));
  assert.equal(created.status, 500);
  assert.equal((await users.PATCH(json('PATCH', { id: 8, password: 'twelve-chars' }))).status, 500);
  assert.equal((await changeOwnPassword(PASSWORD, 'next-password')).status, 500);
  assert.equal(writes().length, 0);
});

test('new users and password changes by an admin are stored with scrypt', async () => {
  const requests = {
    POST: { username: 'new', email: 'n@example.invalid', password: 'first-password', role: 'editor' },
    PUT: { id: 8, username: 'tester', email: 't@example.invalid', password: 'second-password' },
    PATCH: { id: 8, password: 'third-password' },
  };
  for (const [method, body] of Object.entries(requests)) {
    db.queries = [];
    assert.equal((await users[method](json(method, body))).status, 200, method);
    assert.match(db.user.password, SCRYPT, method);
    assert.equal((await verifyPassword(body.password, db.user.password)).ok, true, method);
    assert.ok(writes()[0].params.includes(db.user.password), method);
  }
});

test('nobody sets their own password without the current one, and short passwords are refused', async () => {
  assert.equal((await users.PATCH(json('PATCH', { id: 7, password: 'third-password' }))).status, 403);
  assert.equal((await users.PUT(json('PUT', { id: 7, password: 'third-password' }))).status, 403);
  assert.equal((await users.PATCH(json('PATCH', { id: 8, password: 'short' }))).status, 400);
  assert.equal((await users.POST(json('POST', { username: 'n', email: 'n@example.invalid', password: 'elevenchars' }))).status, 400);
  assert.equal((await changeOwnPassword(PASSWORD, 'elevenchars')).status, 400);
  assert.equal(writes().length, 0);
});

test('changing your own password checks the current one in both formats', async () => {
  assert.equal((await changeOwnPassword('wrong', 'next-password')).status, 400);
  assert.equal(writes().length, 0);

  assert.equal((await changeOwnPassword(PASSWORD, 'next-password')).status, 200);
  assert.match(db.user.password, SCRYPT);

  assert.equal((await changeOwnPassword(PASSWORD, 'other-password')).status, 400);
  assert.equal((await changeOwnPassword('next-password', 'last-password')).status, 200);
  assert.equal((await verifyPassword('last-password', db.user.password)).ok, true);
});
