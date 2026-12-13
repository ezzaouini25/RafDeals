// Run: node --test scripts/tests/paging.test.mjs
//
// MySQL does not accept a bound value as LIMIT or OFFSET, so every admin list writes two
// checked whole numbers into the SQL text instead (lib/paging.ts).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { loadTs, root } from './load-ts.mjs';
import { fakeGuard } from './fake-guard.mjs';

const { NextRequest } = createRequire(path.join(root, 'package.json'))('next/server');
const { pageWindow, MAX_PAGE, MAX_PAGE_SIZE } = loadTs('lib/paging.ts');

const ask = (query, size = 10, clientSize = false) => pageWindow(new URLSearchParams(query), size, clientSize);

test('the page is a whole number from 1 up; anything else is page 1', () => {
  assert.deepEqual(ask(''), { page: 1, limit: 10, offset: 0 });
  assert.equal(ask('page=3').offset, 20);
  for (const junk of ['abc', '-4', '0', '', 'NaN', 'Infinity', '1; DROP TABLE users', '%20']) {
    assert.equal(ask(`page=${junk}`).page, 1, junk);
  }
  assert.equal(ask('page=2.9').page, 2);
  assert.equal(ask('page=999999999').page, MAX_PAGE);
});

test('the page size is fixed unless the list lets the address ask for one, and then it has a cap', () => {
  assert.equal(ask('limit=50', 20).limit, 20);
  assert.equal(ask('limit=50', 20, true).limit, 50);
  assert.equal(ask('limit=1000000', 20, true).limit, MAX_PAGE_SIZE);
  for (const junk of ['abc', '-1', '0', '', 'NaN']) assert.equal(ask(`limit=${junk}`, 20, true).limit, 20, junk);
  for (const result of [ask('page=7&limit=40', 10, true), ask('page=100000&limit=100', 10, true)]) {
    assert.ok(Number.isSafeInteger(result.offset) && result.offset >= 0);
  }
});

// ---- the code itself ----

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : files(full);
  return /\.tsx?$/.test(entry.name) ? [full] : [];
});
const sources = ['app', 'lib', 'components'].flatMap((dir) => files(path.join(root, dir)));

test('no SQL asks for LIMIT ? or OFFSET ?', () => {
  const found = sources.filter((file) => /\b(LIMIT|OFFSET)\s+\?/i.test(fs.readFileSync(file, 'utf8')));
  assert.deepEqual(found.map((file) => path.relative(root, file)), []);
});

test('no query passes a limit or an offset as a bound value', () => {
  const names = /^(limit|offset|pageSize|perPage|skip)$/i;
  const found = [];
  for (const file of sources) {
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (node) => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && /^(execute|query)$/.test(node.expression.name.text)) {
        const values = node.arguments[1];
        if (values && ts.isArrayLiteralExpression(values)) {
          const named = (element) => {
            const inner = ts.isSpreadElement(element) ? element.expression : element;
            return ts.isIdentifier(inner) && names.test(inner.text);
          };
          if (values.elements.some((element) => !ts.isSpreadElement(element) && named(element))) {
            found.push(`${path.relative(root, file)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  assert.deepEqual(found, []);
});

// ---- every admin list, with a hostile address ----

const LISTS = [
  'advertisements', 'articles', 'articles/new', 'authors', 'categories', 'contacts', 'deals', 'members',
  'offers', 'offers/new', 'sponsors', 'subscriptions', 'suspend', 'testimonials', 'users',
];

for (const route of LISTS) {
  test(`${route}: a hostile page and limit give a valid query with matching values`, async () => {
    const queries = [];
    const execute = async (sql, params = []) => {
      queries.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
      return /COUNT\(/i.test(sql) ? [[{ total: 0 }]] : [[]];
    };
    const pool = { execute, query: execute };
    const { GET } = loadTs(`app/api/admin/${route}/route.ts`, {
      'next/cache': { revalidatePath() {}, revalidateTag() {}, unstable_cache: (fn) => fn },
      '@/lib/admin-guard': fakeGuard('owner', { rolesActive: true }),
      '@/lib/db': { __esModule: true, default: pool },
      '@/lib/mysql': { getMysqlPool: () => pool, isDbConfigured: () => true },
      '@vercel/blob': { put: async () => ({ url: '' }), del: async () => {}, list: async () => ({ blobs: [] }) },
    });

    for (const query of ['page=abc&limit=zzz', 'page=-4&limit=1e9', 'page=0&limit=-5', 'page=99999999999&limit=100000']) {
      queries.length = 0;
      const res = await GET(new NextRequest(`http://localhost/api/admin/${route}?${query}`));
      assert.ok(res.status < 500, `${route} ${query}: ${res.status}`);
      const lists = queries.filter((q) => /\bLIMIT\b/i.test(q.sql) && !/LIMIT 1$/.test(q.sql));
      assert.ok(lists.length > 0, `${route} runs a paged query`);
      for (const q of queries) {
        assert.doesNotMatch(q.sql, /\b(LIMIT|OFFSET)\s+(\?|NaN|-|undefined)/i, q.sql);
        const marks = (q.sql.match(/\?/g) ?? []).length;
        assert.equal(q.params.length, marks, `${route} ${query}: ${marks} placeholders, ${q.params.length} values in: ${q.sql}`);
      }
      for (const q of lists) assert.match(q.sql, /LIMIT \d+( OFFSET \d+)?(\s|$)/, q.sql);
    }
  });
}
