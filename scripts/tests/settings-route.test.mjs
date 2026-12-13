// Run: node --test scripts/tests/settings-route.test.mjs
//
// /api/admin/settings is each person's own profile, for admins and editors.
// The database and file storage here are fakes.

import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

const { NextRequest } = createRequire(path.join(root, 'package.json'))('next/server');

process.env.SESSION_SECRET = 'settings-test-secret'; // read when lib/admin-auth.ts loads

const SELF = 7;
const SOMEONE_ELSE = 1;
let cookie = null; // the admin_session cookie of the current request
let signedInRole = null;
const queries = [];

const fakes = {
  'next/cache': { revalidatePath: () => {}, revalidateTag: () => {} },
  'next/headers': { cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined) }) },
  '@/lib/db': {
    __esModule: true,
    default: {
      execute: async (sql, params) => {
        // the signed-in account, read on every request
        if (sql === 'SELECT * FROM users WHERE id = ? LIMIT 1') {
          return [[{ id: SELF, role: signedInRole, is_active: 1, is_blocked: 0 }]];
        }
        queries.push({ sql, params });
        if (sql.includes('id != ?')) return [[]]; // username and email are free
        return [[{ id: SELF, picture: null, password: 'x' }]];
      },
    },
  },
  '@vercel/blob': { put: async () => ({ url: '' }), del: async () => {} },
};

const { GET, PUT } = loadTs('app/api/admin/settings/route.ts', fakes);
const { createSessionToken } = loadTs('lib/admin-auth.ts', fakes);

function signIn(role) {
  const user = { id: SELF, name: 'T', username: 't', email: 't@example.invalid', picture: null };
  signedInRole = role;
  cookie = role ? createSessionToken({ ...user, role }) : null;
}

const url = (query) => `http://localhost/api/admin/settings${query}`;
const get = (query = '') => GET(new NextRequest(url(query)));

function put(fields, query = '') {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  return PUT(new NextRequest(url(query), { method: 'PUT', body }));
}

// What the settings screen always sends
const PROFILE = { name: 'New Name', username: 'newname', email: 'new@example.invalid' };
const PROFILE_UPDATE = 'UPDATE users SET name = ?, username = ?, email = ? WHERE id = ?';
const updates = () => queries.filter((q) => /^\s*UPDATE/i.test(q.sql));

beforeEach(() => {
  queries.length = 0;
});

for (const role of ['admin', 'editor']) {
  test(`${role} can read and change their own profile`, async () => {
    signIn(role);
    assert.equal((await get()).status, 200);
    assert.equal((await put(PROFILE)).status, 200);
    assert.deepEqual(updates(), [
      { sql: PROFILE_UPDATE, params: ['New Name', 'newname', 'new@example.invalid', SELF] },
    ]);
  });
}

test('the user id comes from the session, never from the request', async () => {
  signIn('editor');
  const query = `?id=${SOMEONE_ELSE}&user_id=${SOMEONE_ELSE}`;

  assert.equal((await get(query)).status, 200);
  const ids = { id: SOMEONE_ELSE, user_id: SOMEONE_ELSE, userId: SOMEONE_ELSE };
  assert.equal((await put({ ...PROFILE, ...ids }, query)).status, 200);

  // Every query names the user row in its last parameter
  for (const { sql, params } of queries) {
    assert.equal(params.at(-1), SELF, sql);
    assert.ok(!params.some((value) => String(value) === String(SOMEONE_ELSE)), sql);
  }
  assert.equal(updates().length, 1);
});

test('an editor cannot make themselves admin or change their own status', async () => {
  signIn('editor');
  const attack = { role: 'admin', is_active: '1', is_blocked: '0' };

  const response = await put({ ...PROFILE, ...attack }, '?role=admin&is_blocked=0');
  assert.equal(response.status, 200);
  assert.deepEqual(
    updates().map((q) => q.sql),
    [PROFILE_UPDATE],
  );
  assert.ok(!updates()[0].params.includes('admin'));

  await put(attack); // only the forbidden fields, as a hand-made request could send them
  for (const { sql } of updates()) assert.doesNotMatch(sql, /\b(role|is_active|is_blocked)\b/);
});

test('a name, username or email missing from the request keeps its stored value', async () => {
  signIn('editor');

  assert.equal((await put({ name: 'Only The Name' })).status, 200);
  assert.deepEqual(updates(), [
    { sql: 'UPDATE users SET name = ? WHERE id = ?', params: ['Only The Name', SELF] },
  ]);

  queries.length = 0;
  assert.equal((await put({ email: 'only@example.invalid', username: '' })).status, 200);
  assert.deepEqual(updates(), [
    { sql: 'UPDATE users SET email = ? WHERE id = ?', params: ['only@example.invalid', SELF] },
  ]);

  queries.length = 0;
  assert.equal((await put({ unrelated: 'x' })).status, 400); // nothing to change
  assert.deepEqual(updates(), []);
});

test('role "user" gets 403 and no cookie gets 401, with only the account itself read', async () => {
  signIn('user');
  assert.equal((await get()).status, 403);
  assert.equal((await put({ ...PROFILE, role: 'admin' })).status, 403);

  signIn(null);
  assert.equal((await get()).status, 401);
  assert.equal((await put(PROFILE)).status, 401);

  assert.deepEqual(queries, []);
});
