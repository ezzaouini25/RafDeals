// Run: node --test scripts/tests/logging.test.mjs
//
// Server logs hold no script code, usernames, passwords or database account (SEC-16).
// The database here is a fake.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test, { afterEach, beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import { inspect } from 'node:util';
import { loadTs, root } from './load-ts.mjs';

const { NextRequest } = createRequire(path.join(root, 'package.json'))('next/server');

process.env.SESSION_SECRET = 'logging-test-secret';

let cookie = null;
const fakes = {
  'next/cache': { revalidatePath: () => {}, revalidateTag: () => {} },
  'next/headers': { cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined) }) },
  '@/lib/db': {
    __esModule: true,
    default: {
      execute: async (sql) =>
        sql.includes('FROM users WHERE id') ? [[{ id: 1, role: 'admin', is_active: 1, is_blocked: 0 }]] : [{ insertId: 1 }],
    },
  },
  '@/lib/admin-db': {
    dbGetUserByIdentifier: async () => ({
      id: 7, username: 'private-username', email: 'x@example.invalid', role: 'admin', is_active: 1, is_blocked: 0,
      password: crypto.createHash('sha256').update('private-password').digest('hex'),
    }),
    dbUpgradePasswordHash: async () => true,
  },
};

let logged = [];
const real = { error: console.error, warn: console.warn, log: console.log };
beforeEach(() => {
  logged = [];
  console.error = console.warn = console.log = (...args) => logged.push(args.map((a) => inspect(a)).join(' '));
});
afterEach(() => Object.assign(console, real));

const post = (route, body) =>
  route(new NextRequest('http://localhost/api', { method: 'POST', body }));

test('saving a header script does not log its code', async () => {
  const { POST } = loadTs('app/api/admin/header-scripts/route.ts', fakes);
  cookie = loadTs('lib/admin-auth.ts', fakes).createSessionToken({ id: 1, role: 'admin' });
  const ok = await post(POST, JSON.stringify({ name: 'n', raw_code: '<script>secretCode()</script>' }));
  assert.equal(ok.status, 200);
  const bad = await post(POST, JSON.stringify({ name: 'n', payload: 'secretPayload{' }));
  assert.equal(bad.status, 400);
  assert.doesNotMatch(logged.join('\n'), /secretCode|secretPayload/);
});

test('a login logs no username, and a broken request logs no password', async () => {
  const { POST } = loadTs('app/api/admin/auth/login/route.ts', fakes);
  assert.equal((await post(POST, JSON.stringify({ identifier: 'private-username', password: 'private-password' }))).status, 200);
  assert.equal((await post(POST, '{"password":private-password}')).status, 500);
  const text = logged.join('\n');
  assert.doesNotMatch(text, /private-username|private-pass/);
  assert.match(text, /Login error/);
});

test('the database connection log has no host or account', () => {
  const source = fs.readFileSync(path.join(root, 'lib', 'mysql.ts'), 'utf8');
  const calls = source.match(/console\.(log|warn|error|info)\([\s\S]*?\);/g) ?? [];
  assert.ok(calls.length > 0);
  for (const call of calls) assert.doesNotMatch(call, /config\.(host|user|password|database|port)\b(?!\s*\?\s*')/, call);
});

test('a broken header-script payload is reported without its content', () => {
  const source = fs.readFileSync(path.join(root, 'components', 'HeaderScripts.tsx'), 'utf8');
  assert.doesNotMatch(source, /console\.error\('Error parsing payload:', error\)/);
});
