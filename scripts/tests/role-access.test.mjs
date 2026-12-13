// Run: node --test scripts/tests/role-access.test.mjs
// Add PRINT_TABLE=1 to print the role x route x status table.
//
// Every admin handler is run as owner, admin and editor against a fake database, with the
// real cookie, account check and permission rules. Nothing here reaches real data.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { loadTs, root } from './load-ts.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const { NextRequest } = nodeRequire('next/server');

process.env.SESSION_SECRET = 'role-test-secret';
console.log = console.warn = console.error = () => {};
const print = (text) => process.stdout.write(`${text}\n`);

const ID = { owner: 1, admin: 2, editor: 3 };
let signedIn; // role of the current request
let item; // the offer, deal or article the database holds
let reviewColumns = true;
let owners; // rows of the locking "active owners" query
let queries = [];

const account = (role, id) => ({
  id, role, username: role, email: `${role}@example.invalid`, name: role, picture: null,
  is_active: 1, is_blocked: 0, session_version: 1, must_change_password: 0, password: 'x',
});

async function execute(sql, params = []) {
  queries.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
  if (sql === 'SELECT * FROM users WHERE id = ? LIMIT 1') {
    const [id] = params;
    if (id === ID[signedIn]) return [[account(signedIn, id)]];
    return [[account(id === 90 ? 'owner' : 'editor', id)]];
  }
  if (sql.includes('information_schema')) {
    const rows = ['offers', 'deals', 'articles'].flatMap((table_name) =>
      reviewColumns ? ['created_by', 'review_status', 'review_note'].map((column_name) => ({ table_name, column_name })) : [],
    );
    return [[...rows, { table_name: 'admin_audit_log', column_name: 'action' }]];
  }
  if (/^\s*SELECT/i.test(sql)) {
    if (/COUNT\(/i.test(sql)) return [[{ count: 0, total: 0 }]];
    if (/\b(slug|name|username|email)\s*=\s*\?/i.test(sql)) return [[]]; // "already used?" checks
    return [[{ ...item }]];
  }
  return [{ affectedRows: 1, insertId: 5 }];
}

const connection = {
  beginTransaction: async () => {},
  commit: async () => queries.push({ sql: 'COMMIT' }),
  rollback: async () => queries.push({ sql: 'ROLLBACK' }),
  release: () => {},
  execute: async (sql, params) => (/FOR UPDATE/.test(sql) ? [owners] : execute(sql, params)),
};
const pool = { execute, query: execute, getConnection: async () => connection };

let cookie;
const baseFakes = () => ({
  'next/cache': { revalidatePath() {}, revalidateTag() {}, unstable_cache: (fn) => fn },
  'next/headers': { cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined), set() {}, delete() {} }) },
  '@/lib/db': { __esModule: true, default: pool },
  '@/lib/mysql': { getMysqlPool: () => pool, isDbConfigured: () => true },
  '@vercel/blob': { put: async () => ({ url: '' }), del: async () => {}, list: async () => ({ blobs: [] }) },
});

const { createSessionToken } = loadTs('lib/admin-auth.ts', baseFakes());
const load = (route, fakes = baseFakes()) => loadTs(`app/api/admin/${route}/route.ts`, fakes);

function reset(role) {
  signedIn = role;
  cookie = role ? createSessionToken({ id: ID[role], role, sv: 1 }) : null;
  item = {
    id: 1, title: 't', slug: 's', content: '', name: 'n', picture: null, cover_image: null, image_path: null,
    views: 0, clicks: 0, is_active: 1, created_by: null, review_status: 'approved',
  };
  owners = [{ id: ID.owner }];
  queries = [];
}

const form = (fields) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, String(value));
  return data;
};

const ITEM = { id: 1, title: 'Title', slug: 'new-slug', content: '<p>x</p>', offer_link: 'https://example.invalid' };
const ACCOUNT = { id: 50, username: 'someone', email: 'someone@example.invalid', password: 'twelve-chars!', role: 'editor' };

function request(route, method) {
  const url = `http://localhost/api/admin/${route}?id=1`;
  if (method === 'GET') return new NextRequest(url);
  // for users PUT: a change that every manager of editor accounts may make
  const json = route === 'users' ? (method === 'PUT' ? { id: 50, is_active: false } : ACCOUNT) : { id: 1, action: 'approve', type: 'review' };
  const content = /^(offers|deals|articles|settings|upload)/.test(route);
  return new NextRequest(url, {
    method,
    body: content ? form(ITEM) : JSON.stringify(json),
    ...(content ? {} : { headers: { 'content-type': 'application/json' } }),
  });
}

const O = ['owner'];
const OA = ['owner', 'admin'];
const ALL = ['owner', 'admin', 'editor'];
const every = (who) => ({ GET: who, POST: who, PUT: who, PATCH: who, DELETE: who });
const CONTENT = { GET: ALL, POST: ALL, PUT: OA, DELETE: OA };
const TAXONOMY = { GET: ALL, POST: OA, PUT: OA, DELETE: OA };

// route: who may call each method. This is the task's matrix, written route by route.
const EXPECTED = {
  ...Object.fromEntries(['ads', 'advertisements', 'counters', 'header-scripts', 'legal-pages', 'legal-pages/cleanup-images', 'sponsors'].map((r) => [r, every(O)])),
  users: { GET: OA, POST: OA, PUT: OA, PATCH: OA, DELETE: O },
  ...Object.fromEntries(
    ['members', 'members/action', 'members/read', 'notifications', 'notifications/action', 'notifications/read', 'reviews', 'testimonials', 'testimonials/proof',
      'suspend', 'contacts', 'contacts/read', 'subscriptions', 'subscriptions/notifications', 'subscriptions/read', 'stats', 'media/delete',
    ].map((r) => [r, every(OA)]),
  ),
  ...Object.fromEntries(['offers', 'offers/edit', 'offers/new', 'deals', 'deals/edit', 'articles', 'articles/edit', 'articles/new'].map((r) => [r, CONTENT])),
  categories: TAXONOMY,
  authors: TAXONOMY,
  'review-queue': every(OA),
  activity: every(OA),
  dashboard: every(ALL),
  settings: every(ALL),
  media: every(ALL),
  upload: every(ALL),
  'auth/me': every(ALL),
  'auth/logout': every(ALL),
};

const adminDir = path.join(root, 'app', 'api', 'admin');
function routes(dir = adminDir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return routes(full);
    return entry.name === 'route.ts' ? [path.relative(adminDir, dir).replace(/\\/g, '/')] : [];
  });
}

test('every admin handler calls the permission check (static scan)', () => {
  const output = execFileSync(process.execPath, ['scripts/check-admin-auth.mjs'], { cwd: root }).toString();
  assert.match(output, /0 failed/);
  if (process.env.PRINT_TABLE) print(output.trim().split('\n').pop());
});

test('role x route x method: 403 exactly where the matrix says no, 401 without a session', async () => {
  const rows = [];
  for (const route of routes().filter((r) => r !== 'auth/login').sort()) {
    const handlers = load(route);
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].filter((m) => handlers[m])) {
      const allowed = EXPECTED[route]?.[method];
      assert.ok(allowed, `${method} ${route} is not in the table of this test`);
      const statuses = [];
      for (const role of [...ALL, null]) {
        reset(role);
        const response = await handlers[method](request(route, method));
        const status = response.status;
        statuses.push(status);
        const where = `${method} ${route} as ${role ?? 'nobody'}: ${status}`;
        if (!role) assert.equal(status, 401, where);
        else if (allowed.includes(role)) assert.ok(status !== 401 && status !== 403, where);
        else assert.equal(status, 403, where);
        // a refusal reaches nothing but the account itself
        if (role && !allowed.includes(role)) assert.equal(queries.length, 1, where);
      }
      rows.push(`${method.padEnd(7)}${route.padEnd(29)}${statuses.map((s) => String(s).padEnd(8)).join('')}`);
    }
  }
  if (process.env.PRINT_TABLE) {
    print(`${'METHOD'.padEnd(7)}${'ROUTE'.padEnd(29)}owner   admin   editor  nobody`);
    for (const row of rows) print(row);
    print(`${rows.length} handlers x 4`);
  }
});

test('the middleware never blocks a request that the handler would allow, and blocks owner areas', async () => {
  const { middleware } = loadTs('middleware.ts', {});
  const visit = (pathname, role) =>
    middleware(
      new NextRequest(`https://rafdeals.com${pathname}`, {
        headers: { host: 'rafdeals.com', cookie: `admin_session=${createSessionToken({ id: ID[role], role, sv: 1 })}` },
      }),
    );
  for (const [route, methods] of Object.entries(EXPECTED)) {
    if (route.startsWith('auth/')) continue;
    for (const role of ALL) {
      const may = Object.values(methods).some((who) => who.includes(role));
      const response = await visit(`/api/admin/${route}`, role);
      assert.equal(response.status === 403, !may, `${role} /api/admin/${route}: ${response.status}`);
    }
  }
  const pages = {
    '/admin': ALL, '/admin/offers': ALL, '/admin/offers/new': ALL, '/admin/settings': ALL, '/admin/offers/edit/3': OA,
    '/admin/users': OA, '/admin/testimonials': OA, '/admin/members': OA, '/admin/review-queue': OA, '/admin/activity': OA,
    '/admin/contacts': OA, '/admin/categories': OA, '/admin/header-scripts': O, '/admin/legal-pages': O, '/admin/counters': O,
    '/admin/sponsors': O, '/admin/something-new': O,
  };
  for (const [page, who] of Object.entries(pages)) {
    for (const role of ALL) {
      const response = await visit(page, role);
      assert.equal(response.headers.get('location') === 'https://rafdeals.com/admin', !who.includes(role), `${role} ${page}`);
    }
  }
});

// ------------------------------------------------------------------ what an editor can store

const CREATES = ['offers', 'offers/new', 'deals', 'articles', 'articles/new'];
const SNEAKY = { ...ITEM, is_active: 'true', is_boosted: 'true', review_status: 'approved', created_by: 999, published: 'true' };

// column -> value of an INSERT; a column written as a literal in the SQL is left out
function inserted() {
  const { sql, params } = queries.find((q) => q.sql.startsWith('INSERT INTO'));
  const columns = sql.match(/\(([^)]*)\) VALUES/)[1].split(',').map((c) => c.trim());
  return Object.fromEntries(columns.map((column, i) => [column, params[i]]));
}

const create = async (route, role) => {
  reset(role);
  const response = await load(route).POST(new NextRequest(`http://localhost/api/admin/${route}`, { method: 'POST', body: form(SNEAKY) }));
  assert.equal(response.status, 200, `${role} ${route}`);
  return inserted();
};

for (const route of CREATES) {
  test(`${route}: an editor's item is saved unpublished and waiting, whatever the browser sends`, async () => {
    const row = await create(route, 'editor');
    assert.equal(row.is_active, 0);
    assert.equal(row.is_boosted, 0);
    assert.equal(row.review_status, 'pending');
    assert.equal(row.created_by, ID.editor);

    const published = await create(route, 'admin');
    assert.equal(published.is_active, 1);
    assert.equal(published.review_status, 'approved');
    assert.equal(published.created_by, ID.admin);
  });
}

// A starting score or view count is for an account that may publish; an editor's item starts at the default
const COUNTS = { rating: '4.9', views: '50000', clicks: '777', likes: '12' };
const SCORED = { offers: 'rating', 'offers/new': 'rating', deals: 'rating', 'articles/new': 'views' };

for (const [route, column] of Object.entries(SCORED)) {
  test(`${route}: an editor cannot start a new item with a ${column}`, async () => {
    const wanted = column === 'rating' ? 4.9 : 50000;
    const submit = async (role) => {
      reset(role);
      const response = await load(route).POST(
        new NextRequest(`http://localhost/api/admin/${route}`, { method: 'POST', body: form({ ...SNEAKY, ...COUNTS }) }),
      );
      assert.equal(response.status, 200, `${role} ${route}`);
      return inserted();
    };
    const editor = await submit('editor');
    assert.equal(editor[column], column === 'rating' ? null : 0, route);
    assert.ok(!Object.keys(editor).some((name) => ['clicks', 'likes'].includes(name)), 'no other count is written');
    assert.equal(editor.is_boosted, 0);

    const admin = await submit('admin');
    assert.equal(Number(admin[column]), wanted, 'an admin can still set it');
  });
}

test('own-draft editing on: an editor cannot add a score or a count to a draft either', async () => {
  const permissions = permissionsWithOwnDrafts();
  const fakes = { ...baseFakes(), './permissions': permissions, '@/lib/permissions': permissions };
  for (const route of UPDATES) {
    reset('editor');
    Object.assign(item, ITEMS['own draft']);
    const body = form({ id: 1, title: 'Changed', ...COUNTS });
    const response = await load(route, fakes).PUT(new NextRequest(`http://localhost/api/admin/${route}`, { method: 'PUT', body }));
    assert.equal(response.status, 200, route);
    const update = queries.find((q) => /^UPDATE (offers|deals|articles) SET/.test(q.sql));
    const set = update.sql.match(/SET (.*) WHERE/)[1].split(', ').map((part) => part.split(' ')[0]);
    for (const column of ['rating', 'views', 'clicks', 'is_boosted']) assert.ok(!set.includes(column), `${route} writes ${column}`);
    assert.ok(set.includes('title'), route);
  }
});

// ------------------------------------------------------------------ editing own drafts, both settings

// lib/permissions.ts as it would be with the switch turned on
function permissionsWithOwnDrafts() {
  const source = fs.readFileSync(path.join(root, 'lib', 'permissions.ts'), 'utf8');
  const changed = source.replace('EDITOR_CAN_EDIT_OWN_DRAFTS = false', 'EDITOR_CAN_EDIT_OWN_DRAFTS = true');
  assert.notEqual(changed, source);
  const target = { exports: {} };
  const { outputText } = ts.transpileModule(changed, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  new Function('module', 'exports', outputText)(target, target.exports);
  return target.exports;
}

const UPDATES = ['offers', 'offers/edit', 'offers/new', 'deals', 'deals/edit', 'articles', 'articles/edit', 'articles/new'];
const ITEMS = {
  'own draft': { is_active: 0, created_by: ID.editor, review_status: 'draft' },
  'own waiting': { is_active: 0, created_by: ID.editor, review_status: 'pending' },
  'own approved': { is_active: 0, created_by: ID.editor, review_status: 'approved' },
  'own published': { is_active: 1, created_by: ID.editor, review_status: 'pending' },
  'another editor’s draft': { is_active: 0, created_by: 99, review_status: 'draft' },
  'old item with no author': { is_active: 0, created_by: null, review_status: 'draft' },
};

async function edit(route, state, fakes) {
  reset('editor');
  Object.assign(item, ITEMS[state]);
  const body = form({ id: 1, title: 'Changed', is_active: 'true', is_boosted: 'true' });
  const response = await load(route, fakes).PUT(new NextRequest(`http://localhost/api/admin/${route}`, { method: 'PUT', body }));
  const update = queries.find((q) => /^UPDATE (offers|deals|articles) SET/.test(q.sql));
  return { status: response.status, update };
}

test('own-draft editing off: an editor edits nothing', async () => {
  for (const route of UPDATES) {
    for (const state of Object.keys(ITEMS)) {
      const { status, update } = await edit(route, state, baseFakes());
      assert.equal(status, 403, `${route} ${state}`);
      assert.equal(update, undefined);
    }
  }
});

test('own-draft editing on: only own drafts and waiting items, and they stay unpublished', async () => {
  const permissions = permissionsWithOwnDrafts();
  const fakes = { ...baseFakes(), './permissions': permissions, '@/lib/permissions': permissions };
  for (const route of UPDATES) {
    for (const state of Object.keys(ITEMS)) {
      const { status, update } = await edit(route, state, fakes);
      if (state === 'own draft' || state === 'own waiting') {
        assert.equal(status, 200, `${route} ${state}`);
        const set = update.sql.match(/SET (.*) WHERE/)[1].split(', ').map((part) => part.split(' ')[0]);
        const value = (column) => update.params[set.indexOf(column)];
        assert.equal(value('is_active'), 0, route);
        assert.equal(value('review_status'), 'pending', route);
        assert.ok(!set.includes('is_boosted') && !set.includes('created_by'), route);
      } else {
        assert.equal(status, 403, `${route} ${state}`);
        assert.equal(update, undefined);
      }
    }
  }
});

test('publishing an item by an admin approves it', async () => {
  for (const route of UPDATES) {
    reset('admin');
    const response = await load(route).PUT(new NextRequest(`http://localhost/api/admin/${route}`, { method: 'PUT', body: form({ id: 1, is_active: 'true' }) }));
    assert.equal(response.status, 200, route);
    const update = queries.find((q) => /^UPDATE (offers|deals|articles) SET/.test(q.sql));
    assert.match(update.sql, /is_active = \?, review_status = \?, review_note = \?/, route);
    assert.deepEqual(update.params.slice(-4), [1, 'approved', null, 1], route);
  }
});

// ------------------------------------------------------------------ review queue

const review = (body) =>
  load('review-queue').POST(
    new NextRequest('http://localhost/api/admin/review-queue', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
  );
const writes = () => queries.filter((q) => /^(INSERT|UPDATE|DELETE)/.test(q.sql));

test('approve keeps an item unpublished unless the reviewer chooses to publish; reject needs a reason', async () => {
  for (const [type, table] of [['offer', 'offers'], ['deal', 'deals'], ['article', 'articles']]) {
    reset('admin');
    assert.equal((await review({ type, id: 4, action: 'approve' })).status, 200);
    assert.equal(writes()[0].sql, `UPDATE ${table} SET review_status = ?, review_note = ? WHERE id = ? AND review_status = 'pending'`);
    assert.deepEqual(writes()[0].params, ['approved', null, 4]);

    reset('admin');
    assert.equal((await review({ type, id: 4, action: 'publish' })).status, 200);
    assert.match(writes()[0].sql, /is_active = 1 WHERE/);

    reset('admin');
    assert.equal((await review({ type, id: 4, action: 'reject', reason: '  ' })).status, 400);
    assert.deepEqual(writes(), []);
    assert.equal((await review({ type, id: 4, action: 'reject', reason: ' Add the terms. ' })).status, 200);
    assert.deepEqual(writes()[0].params, ['draft', 'Add the terms.', 4]);
  }
});

test('the queue refuses anything else', async () => {
  for (const body of [{ type: 'users', id: 1, action: 'approve' }, { type: 'offer', id: '1 OR 1', action: 'approve' }, { type: 'offer', id: 1, action: 'delete' }]) {
    reset('admin');
    assert.equal((await review(body)).status, 400, JSON.stringify(body));
    assert.deepEqual(writes(), []);
  }
});

// ------------------------------------------------------------------ accounts

const users = (method, body) =>
  load('users')[method](
    new NextRequest('http://localhost/api/admin/users', { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
  );

test('a changed role, a disabled account and a reset password end that account’s sessions', async () => {
  for (const [method, body] of [['PUT', { id: 50, role: 'admin' }], ['PUT', { id: 50, is_active: false }], ['PUT', { id: 50, is_blocked: true }], ['PATCH', { id: 50, password: 'twelve-chars!' }]]) {
    reset('owner');
    assert.equal((await users(method, body)).status, 200);
    assert.match(writes()[0].sql, /session_version = session_version \+ 1/, JSON.stringify(body));
  }
  reset('owner');
  assert.equal((await users('PUT', { id: 50, name: 'New name' })).status, 200);
  assert.doesNotMatch(writes()[0].sql, /session_version/);
});

test('a created account must change its first password', async () => {
  reset('admin');
  assert.equal((await users('POST', ACCOUNT)).status, 200);
  assert.match(writes()[0].sql, /must_change_password\) VALUES \(\?, \?, \?, \?, \?, \?, \?, 1\)/);
});

test('an admin cannot create or touch an admin or owner', async () => {
  reset('admin');
  assert.equal((await users('POST', { ...ACCOUNT, role: 'admin' })).status, 403);
  for (const [method, body] of [['PUT', { id: 90, is_active: false }], ['PATCH', { id: 90, password: 'twelve-chars!' }], ['PUT', { id: 50, role: 'admin' }]]) {
    assert.equal((await users(method, body)).status, 403, JSON.stringify(body));
  }
  assert.deepEqual(writes(), []);
});

test('an owner is removed only while the person doing it is still an active owner', async () => {
  reset('owner');
  owners = [{ id: ID.owner }, { id: 90 }];
  assert.equal((await users('PUT', { id: 90, role: 'admin' })).status, 200);
  assert.ok(queries.some((q) => q.sql === 'COMMIT'));

  for (const [method, body] of [['PUT', { id: 90, role: 'admin' }], ['PUT', { id: 90, is_active: false }], ['DELETE', { id: 90 }]]) {
    reset('owner');
    owners = [{ id: 90 }]; // meanwhile the actor lost the owner role
    assert.equal((await users(method, body)).status, 400, method);
    assert.ok(queries.some((q) => q.sql === 'ROLLBACK'));
    assert.deepEqual(writes(), []);
  }
});

test('nobody changes their own role, and the user list shows no password', async () => {
  reset('owner');
  assert.equal((await users('PUT', { id: ID.owner, role: 'admin' })).status, 403);
  assert.equal((await users('DELETE', { id: ID.owner })).status, 403);
  assert.deepEqual(writes(), []);

  reset('admin');
  await load('users').GET(new NextRequest('http://localhost/api/admin/users'));
  const list = queries.find((q) => q.sql.includes('ORDER BY created_at'));
  assert.doesNotMatch(list.sql, /password,|\*|, password /);
  assert.match(list.sql, /role = 'editor'/);
});

// ------------------------------------------------------------------ uploads

test('editor uploads are rate limited; the payment proof folder cannot be browsed', async () => {
  const upload = load('upload');
  const send = (role) => {
    reset(role);
    return upload.POST(new NextRequest('http://localhost/api/admin/upload', { method: 'POST', body: form({ type: 'offers' }) }));
  };
  for (let i = 0; i < 30; i++) assert.equal((await send('editor')).status, 400); // no file
  assert.equal((await send('editor')).status, 429);
  assert.equal((await send('admin')).status, 400);

  reset('editor');
  for (const folder of ['testimonials', 'users', '..']) {
    const response = await load('media').GET(new NextRequest(`http://localhost/api/admin/media?folder=${folder}`));
    assert.equal(response.status, 400, folder);
  }
});
