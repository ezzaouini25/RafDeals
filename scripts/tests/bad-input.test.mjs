// Run: node --test scripts/tests/bad-input.test.mjs
//
// Empty or wrong input on the authors routes and on the DELETE routes of offers, articles
// and deals is answered with 400 ("you sent something wrong"), never 500, and never reaches
// the database. A good request still works.

import assert from 'node:assert/strict';
import path from 'node:path';
import test, { afterEach, beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';
import { fakeGuard } from './fake-guard.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const { NextRequest } = nodeRequire('next/server');

let queries;
const real = { log: console.log, warn: console.warn, error: console.error };
beforeEach(() => {
  queries = [];
  console.log = console.warn = console.error = () => {};
});
afterEach(() => Object.assign(console, real));

const pool = {
  execute: async (sql, params = []) => {
    queries.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
    if (/^\s*SELECT/i.test(sql) && !/COUNT\(/i.test(sql)) return [[{ id: 7, title: 'T', content: '', cover_image: null, picture: null }]];
    if (/COUNT\(/i.test(sql)) return [[{ total: 0 }]];
    return [{ affectedRows: 1, insertId: 9 }];
  },
};
const fakes = {
  'next/cache': { revalidatePath() {}, revalidateTag() {} },
  '@/lib/db': { __esModule: true, default: pool },
  '@/lib/admin-guard': fakeGuard('owner', { rolesActive: true }),
  '@/lib/audit': { audit: async () => {}, editAction: () => 'edited' },
  '@/lib/revalidate': new Proxy({}, { get: () => () => {} }),
  '@/lib/upload': { deleteImage: async () => {} },
  '@vercel/blob': { del: async () => {}, put: async () => ({ url: '' }) },
};
const load = (route) => loadTs(`app/api/admin/${route}/route.ts`, fakes);
const writes = () => queries.filter((q) => !/^SELECT/i.test(q.sql));

const send = (route, method, { query = '', body, type } = {}) =>
  load(route)[method](
    new NextRequest(`http://localhost/api/admin/${route}${query}`, {
      method,
      ...(body !== undefined && { body, headers: type ? { 'content-type': type } : undefined }),
    }),
  );
const json = (body) => ({ body: typeof body === 'string' ? body : JSON.stringify(body), type: 'application/json' });
const form = (fields) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return { body: data };
};

const DELETE_ROUTES = ['offers', 'offers/new', 'deals', 'articles', 'articles/new'];
const BAD_BODIES = {
  'no body': {},
  'an empty body': json(''),
  'text that is not JSON': json('this is not json'),
  'JSON null': json('null'),
  'a number': json('7'),
  'an empty object': json({}),
  'an id that is text': json({ id: 'abc' }),
  'an id that is a list': json({ id: [7] }),
  'an id that is an object': json({ id: { a: 1 } }),
  'an id of zero': json({ id: 0 }),
  'a negative id': json({ id: -3 }),
  'a fraction': json({ id: 1.5 }),
  'an id with text after it': json({ id: '7abc' }),
  'an enormous id': json({ id: 1e300 }),
};

for (const route of DELETE_ROUTES) {
  test(`DELETE ${route}: bad input is 400 and changes nothing`, async () => {
    for (const [name, input] of Object.entries(BAD_BODIES)) {
      const response = await send(route, 'DELETE', input);
      assert.equal(response.status, 400, `${route} with ${name}`);
      const body = await response.json();
      assert.equal(typeof body.error, 'string');
    }
    assert.deepEqual(queries, [], 'the database was not asked anything');
  });

  test(`DELETE ${route}: a good id still deletes`, async () => {
    for (const id of [7, '7']) {
      queries = [];
      const response = await send(route, 'DELETE', json({ id }));
      assert.equal(response.status, 200, `${route} id ${id}`);
      assert.ok(writes().some((q) => /^DELETE FROM (offers|deals|articles) WHERE id = \?$/.test(q.sql) && q.params[0] === 7));
    }
  });
}

test('authors: a bad id is 400 on PUT and DELETE', async () => {
  for (const query of ['', '?id=', '?id=abc', '?id=0', '?id=-4', '?id=1.5', '?id=7abc', '?id=1e3', '?id=%20', '?id=99999999999999999999999']) {
    const put = await send('authors', 'PUT', { query, ...form({ name: 'Sam' }) });
    assert.equal(put.status, 400, `PUT ${query}`);
    const del = await send('authors', 'DELETE', { query });
    assert.equal(del.status, 400, `DELETE ${query}`);
  }
  assert.deepEqual(queries, []);
});

test('authors: an empty or unreadable body is 400 on POST and PUT', async () => {
  const bodies = {
    'no body': {},
    'an empty body': { body: '', type: 'application/x-www-form-urlencoded' },
    'JSON where a form is expected': json({ name: 'Sam' }),
    'text': { body: 'name=Sam', type: 'text/plain' },
    'a broken multipart body': { body: 'garbage', type: 'multipart/form-data; boundary=xyz' },
  };
  for (const [name, input] of Object.entries(bodies)) {
    assert.equal((await send('authors', 'POST', input)).status, 400, `POST with ${name}`);
    assert.equal((await send('authors', 'PUT', { query: '?id=7', ...input })).status, 400, `PUT with ${name}`);
  }
  assert.deepEqual(queries, []);
});

test('authors: a missing, empty or non-text name is 400', async () => {
  const file = new File(['x'], 'name.txt', { type: 'text/plain' });
  for (const fields of [{}, { name: '' }, { name: '   ' }, { name: file }]) {
    assert.equal((await send('authors', 'POST', form(fields))).status, 400, JSON.stringify(Object.keys(fields)));
    assert.equal((await send('authors', 'PUT', { query: '?id=7', ...form(fields) })).status, 400);
  }
  assert.deepEqual(queries, []);
});

test('authors: good requests still work', async () => {
  const created = await send('authors', 'POST', form({ name: ' Sam ', bio: 'Writes', is_active: 'true' }));
  assert.equal(created.status, 200);
  assert.deepEqual(writes()[0].params, ['Sam', null, 'Writes', 1]);

  queries = [];
  const updated = await send('authors', 'PUT', { query: '?id=7', ...form({ name: 'Sam B', is_active: '1' }) });
  assert.equal(updated.status, 200);
  assert.ok(writes().some((q) => q.sql.startsWith('UPDATE authors') && q.params.at(-1) === 7));

  queries = [];
  const removed = await send('authors', 'DELETE', { query: '?id=7' });
  assert.equal(removed.status, 200);
  assert.ok(writes().some((q) => q.sql === 'DELETE FROM authors WHERE id = ?' && q.params[0] === 7));
});
