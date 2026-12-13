// Run: node --test scripts/tests/categories-sort.test.mjs
//
// The categories list writes its sort order into the SQL text.
// Only fixed column names and ASC or DESC may get there. The database here is a fake.

import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

const { NextRequest } = createRequire(path.join(root, 'package.json'))('next/server');

process.env.SESSION_SECRET = 'categories-test-secret'; // read when lib/admin-auth.ts loads

let cookie = null;
const queries = [];

const fakes = {
  'next/headers': { cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined) }) },
  '@/lib/db': {
    __esModule: true,
    default: {
      execute: async (sql, params) => {
        // the signed-in account, read on every request
        if (sql.includes('FROM users WHERE id')) return [[{ id: 7, role: 'editor', is_active: 1, is_blocked: 0 }]];
        queries.push({ sql, params });
        return [sql.includes('as total FROM categories') ? [{ total: 0 }] : []];
      },
    },
  },
};

const { GET } = loadTs('app/api/admin/categories/route.ts', fakes);
const { createSessionToken } = loadTs('lib/admin-auth.ts', fakes);
const editor = { id: 7, name: 'T', username: 't', email: 't@example.invalid', picture: null };
cookie = createSessionToken({ ...editor, role: 'editor' });

// The ORDER BY of the list query for these URL parameters
async function orderFor(parameters) {
  queries.length = 0;
  const url = `http://localhost/api/admin/categories?${new URLSearchParams(parameters)}`;
  const response = await GET(new NextRequest(url));
  assert.equal(response.status, 200);
  return queries[0].sql.match(/ORDER BY[^\r\n]*/)[0].trim();
}

const MALICIOUS = [
  'asc, (SELECT password FROM users LIMIT 1)',
  'DESC; DROP TABLE categories; --',
  ", IF((SELECT SUBSTRING(password, 1, 1) FROM users LIMIT 1) = 'a', c.id, c.name)",
];
const DEFAULT_ORDER = 'ORDER BY c.name ASC';

test('a malicious sort direction gives the default order and never reaches the SQL', async () => {
  for (const value of [...MALICIOUS, 'sideways']) {
    assert.equal(await orderFor({ sortBy: 'name', sortOrder: value }), DEFAULT_ORDER, value);
    assert.ok(!queries.some((q) => q.sql.includes(value)), value);
  }
});

test('a malicious or unknown sort column gives the default order', async () => {
  for (const value of [...MALICIOUS, 'password', 'constructor', '__proto__']) {
    assert.equal(await orderFor({ sortBy: value, sortOrder: 'desc' }), DEFAULT_ORDER, value);
    if (value.includes(' ')) assert.ok(!queries.some((q) => q.sql.includes(value)), value);
  }
});

test('the sorts the screen uses still work', async () => {
  const cases = [
    [{}, DEFAULT_ORDER],
    [{ sortBy: 'name', sortOrder: 'desc' }, 'ORDER BY c.name DESC'],
    [{ sortBy: 'total_usage', sortOrder: 'asc' }, 'ORDER BY total_usage ASC'],
    [{ sortBy: 'created_at', sortOrder: 'DESC' }, 'ORDER BY c.created_at DESC'],
    [{ sortBy: 'type', sortOrder: 'asc' }, 'ORDER BY (c.for_offers + c.for_deals + c.for_articles) ASC'],
  ];
  for (const [parameters, expected] of cases) {
    const order = await orderFor(parameters);
    assert.equal(order.toUpperCase(), expected.toUpperCase(), JSON.stringify(parameters));
  }
});
