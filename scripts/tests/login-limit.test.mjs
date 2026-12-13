// Run: node --test scripts/tests/login-limit.test.mjs
//
// 5 failed logins in 15 minutes lock that address and that username for
// 15 minutes (SEC-07). The database here is a fake.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { afterEach, beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

const { NextRequest } = createRequire(path.join(root, 'package.json'))('next/server');

process.env.SESSION_SECRET = 'login-limit-test-secret';

const LOCKED = 'Invalid credentials. Too many attempts, please try again later.';
const MINUTE = 60_000;

let lookups = 0;
let broken = false;
let login;
const logRows = []; // what the activity log would have stored
const fakes = {
  '@/lib/db': {
    __esModule: true,
    default: {
      execute: async (sql, params = []) => {
        if (sql.includes('information_schema')) return [[{ table_name: 'admin_audit_log', column_name: 'action' }]];
        logRows.push(params);
        return [{}];
      },
    },
  },
  '@/lib/admin-db': {
    dbGetUserByIdentifier: async (identifier) => {
      lookups++;
      if (broken) throw new Error('no database');
      if (!['tester', 'other'].includes(identifier.trim().toLowerCase())) return null;
      const password = crypto.createHash('sha256').update('right').digest('hex');
      return { id: 1, username: identifier, email: 'x@example.invalid', role: 'admin', password, is_active: 1, is_blocked: 0 };
    },
    dbUpgradePasswordHash: async () => true,
  },
};

const real = { error: console.error, warn: console.warn, log: console.log, now: Date.now };
let clock;
beforeEach(() => {
  // A new copy of the route has empty counters
  login = loadTs('app/api/admin/auth/login/route.ts', fakes).POST;
  lookups = 0;
  broken = false;
  clock = real.now();
  Date.now = () => clock;
  console.error = console.warn = console.log = () => {};
});
afterEach(() => {
  Date.now = real.now;
  Object.assign(console, { error: real.error, warn: real.warn, log: real.log });
});

const signIn = (identifier, password, ip = '203.0.113.1') =>
  login(
    new NextRequest('http://localhost/api/admin/auth/login', {
      method: 'POST',
      headers: ip ? { 'cf-connecting-ip': ip } : {},
      body: JSON.stringify({ identifier, password }),
    }),
  );

async function fail(times, identifier = 'tester', ip) {
  for (let i = 0; i < times; i++) assert.equal((await signIn(identifier, 'wrong', ip)).status, 401);
}

test('the sixth attempt is refused, even with the right password', async () => {
  await fail(5);
  lookups = 0;
  const response = await signIn('tester', 'right');
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), String(15 * 60));
  assert.deepEqual(await response.json(), { error: LOCKED });
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(lookups, 0, 'a locked attempt never reaches the database');
});

test('the lock ends after 15 minutes, and Retry-After counts down', async () => {
  await fail(5);
  clock += 14 * MINUTE;
  assert.equal((await signIn('tester', 'right')).headers.get('retry-after'), '60');
  clock += MINUTE + 1000;
  assert.equal((await signIn('tester', 'right')).status, 200);
});

test('failures older than 15 minutes do not count', async () => {
  await fail(4);
  clock += 16 * MINUTE;
  await fail(4);
  assert.equal((await signIn('tester', 'right')).status, 200);
});

test('a username is locked for every address, whatever its spelling', async () => {
  for (let i = 1; i <= 5; i++) await fail(1, i % 2 ? 'tester' : ' Tester ', `198.51.100.${i}`);
  assert.equal((await signIn('TESTER', 'right', '198.51.100.99')).status, 429);
  assert.equal((await signIn('other', 'right', '198.51.100.99')).status, 200);
});

test('an address is locked for every username', async () => {
  for (let i = 1; i <= 5; i++) await fail(1, `guess${i}`);
  assert.equal((await signIn('tester', 'right')).status, 429);
  assert.equal((await signIn('tester', 'right', '203.0.113.2')).status, 200);
});

test('an unknown username is locked in the same way as a real one', async () => {
  await fail(5, 'nobody');
  const response = await signIn('nobody', 'wrong');
  assert.equal(response.status, 429);
  assert.deepEqual(await response.json(), { error: LOCKED });
});

test('a good login clears the count of that username', async () => {
  await fail(4);
  assert.equal((await signIn('tester', 'right')).status, 200);
  await fail(4, 'tester', '203.0.113.2');
  assert.equal((await signIn('tester', 'right', '203.0.113.3')).status, 200);
});

test('good logins never lock an address', async () => {
  for (let i = 0; i < 20; i++) assert.equal((await signIn('tester', 'right')).status, 200);
});

test('attempts sent all at once are limited too', async () => {
  const responses = await Promise.all(Array.from({ length: 12 }, () => signIn('tester', 'wrong')));
  const statuses = responses.map((response) => response.status).sort();
  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429, 429, 429, 429, 429, 429, 429]);
});

test('a server error is not counted as a failed login', async () => {
  broken = true;
  for (let i = 0; i < 10; i++) assert.equal((await signIn('tester', 'right')).status, 500);
  broken = false;
  assert.equal((await signIn('tester', 'right')).status, 200);
});

test('visitors with no address header do not share one count', async () => {
  for (let i = 1; i <= 8; i++) await fail(1, `guess${i}`, null);
  assert.equal((await signIn('tester', 'right', null)).status, 200);
});

test('sign-ins are logged without what was typed, and a locked-out attempt adds no row', async () => {
  const send = (identifier, password) =>
    login(new Request('https://example.invalid/api/admin/auth/login', { method: 'POST', body: JSON.stringify({ identifier, password }) }));
  logRows.length = 0;
  await send('typed-secret-in-the-wrong-box', 'wrong-secret');
  for (let i = 0; i < 7; i++) await send('tester', 'wrong-secret');
  // five failures, then locked
  assert.ok(logRows.length >= 4 && logRows.length <= 6, String(logRows.length));
  assert.doesNotMatch(JSON.stringify(logRows), /typed-secret|wrong-secret|example\.invalid/);
  assert.deepEqual(logRows[0].slice(0, 5), [null, null, null, '', 'sign-in failed']);
  assert.deepEqual(logRows[1].slice(0, 5), [1, 'tester', 1, 'admin', 'sign-in failed']);
});
