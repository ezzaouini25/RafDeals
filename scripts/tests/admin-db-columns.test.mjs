// Run: node --test scripts/tests/admin-db-columns.test.mjs
//
// Three functions in lib/admin-db.ts build SQL from the keys of the request body.
// Only their own column names may reach the SQL text. The database here is a fake.

import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { loadTs } from './load-ts.mjs';

const queries = [];
const { dbCreateAd, dbUpdateAd, dbEditCommentTestimonial } = loadTs('lib/admin-db.ts', {
  '@/lib/mysql': {
    isDbConfigured: () => true,
    getMysqlPool: () => ({
      execute: async (sql, params) => {
        queries.push({ sql, params });
        return [{ insertId: 1 }];
      },
    }),
  },
});

beforeEach(() => {
  queries.length = 0;
});

// JSON.parse, as req.json() does, can create an own key called "__proto__"
const PROTOTYPE_KEYS = JSON.parse('{"__proto__": "p", "constructor": "c", "toString": "t"}');
const HOSTILE_VALUE = "'); DROP TABLE users; --";

test('dbCreateAd drops unknown and malicious keys, and keeps values as parameters', async () => {
  await dbCreateAd({
    ...PROTOTYPE_KEYS,
    title: HOSTILE_VALUE,
    is_active: true,
    id: 99,
    not_a_column: 'unknown',
    'title) VALUES ((SELECT password FROM users LIMIT 1)) -- ': 'malicious',
  });

  assert.deepEqual(queries, [
    { sql: 'INSERT INTO ads (title, is_active) VALUES (?, ?)', params: [HOSTILE_VALUE, true] },
  ]);
});

test('dbUpdateAd drops unknown and malicious keys', async () => {
  await dbUpdateAd(5, {
    ...PROTOTYPE_KEYS,
    ad_code: HOSTILE_VALUE,
    created_at: '2000-01-01',
    not_a_column: 'unknown',
    'ad_code = (SELECT password FROM users LIMIT 1), title': 'malicious',
  });

  assert.deepEqual(queries, [
    { sql: 'UPDATE ads SET ad_code = ? WHERE id = ?', params: [HOSTILE_VALUE, 5] },
  ]);
});

test('dbEditCommentTestimonial drops unknown and malicious keys', async () => {
  await dbEditCommentTestimonial(7, {
    ...PROTOTYPE_KEYS,
    content: HOSTILE_VALUE,
    rating: 4,
    is_approved: 1,
    type: 'testimonial',
    author_email: 'someone@example.invalid',
    not_a_column: 'unknown',
    'content = (SELECT password FROM users LIMIT 1), author_name': 'malicious',
  });

  assert.deepEqual(queries, [
    {
      sql: 'UPDATE comments_testimonials SET content = ?, rating = ? WHERE id = ?',
      params: [HOSTILE_VALUE, 4, 7],
    },
  ]);
});

test('a body with no allowed key sends no query at all', async () => {
  const body = { not_a_column: 'x', 'id = 0 OR 1=1; --': 'y' };

  assert.equal(await dbCreateAd(body), null);
  assert.equal(await dbUpdateAd(1, body), false);
  assert.equal(await dbEditCommentTestimonial(1, body), false);
  assert.deepEqual(queries, []);
});

test('everything the admin screens send is still saved', async () => {
  const ad = { title: 't', placement_location: 'header_banner', ad_code: '<b>x</b>', is_active: true };
  await dbCreateAd(ad);
  await dbUpdateAd(3, ad);
  await dbUpdateAd(3, { is_active: false });
  await dbEditCommentTestimonial(4, { content: 'c', rating: 5 });

  assert.deepEqual(
    queries.map((q) => q.sql),
    [
      'INSERT INTO ads (title, placement_location, ad_code, is_active) VALUES (?, ?, ?, ?)',
      'UPDATE ads SET title = ?, placement_location = ?, ad_code = ?, is_active = ? WHERE id = ?',
      'UPDATE ads SET is_active = ? WHERE id = ?',
      'UPDATE comments_testimonials SET content = ?, rating = ? WHERE id = ?',
    ],
  );
});
