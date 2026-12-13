// Run: node --test scripts/tests/small-fixes.test.mjs
//
// Small fixes carried over from earlier phases. The database here is a fake.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';

const { NextRequest } = createRequire(path.join(root, 'package.json'))('next/server');
const source = (file) => fs.readFileSync(path.join(root, file), 'utf8');

process.env.SESSION_SECRET = 'small-fixes-test-secret';

test('the blog offers "Most Popular" once, and no second sort with the same order', () => {
  for (const file of ['app/blog/BlogListing.tsx', 'app/blog/category/[categorySlug]/BlogCategoryView.tsx']) {
    assert.match(source(file), /'Most Popular'/, file);
    assert.doesNotMatch(source(file), /Most Viewed|most-viewed/, file);
  }
  assert.doesNotMatch(source('lib/listing.ts'), /most-viewed/);
});

test('the testimonial form label is spelled correctly', () => {
  const text = source('components/sections/TestimonialForm.tsx');
  assert.doesNotMatch(text, /Categorys/);
  assert.match(text, />Categories \*</);
});

test('the current legal page is marked for readers without the word "Active"', () => {
  const text = source('app/legal/[slug]/page.tsx');
  assert.doesNotMatch(text, />\s*Active\s*</);
  assert.match(text, /aria-current=\{isActive \? 'page' : undefined\}/);
});

// Like MySQL, refuse a query whose parameters do not match its placeholders
function usersRoute() {
  const queries = [];
  const fakes = {
    'next/headers': { cookies: async () => ({ get: () => ({ value: token }) }) },
    '@/lib/db': {
      __esModule: true,
      default: {
        execute: async (sql, params = []) => {
          const marks = sql.split('?').length - 1;
          if (marks !== params.length) throw new Error('Incorrect arguments to mysqld_stmt_execute');
          // the signed-in account, read on every request
          if (sql === 'SELECT * FROM users WHERE id = ? LIMIT 1') return [[{ id: 1, role: 'admin', is_active: 1 }]];
          queries.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
          return [sql.includes('COUNT(*)') ? [{ total: 45 }] : [{ id: 1, username: 'a' }]];
        },
      },
    },
  };
  const token = loadTs('lib/admin-auth.ts', fakes).createSessionToken({ id: 1, role: 'admin' });
  const { GET } = loadTs('app/api/admin/users/route.ts', fakes);
  return { queries, get: (query) => GET(new NextRequest(`http://localhost/api/admin/users${query}`)) };
}

test('the users list writes LIMIT and OFFSET as clamped numbers, with only the search as parameters', async () => {
  const route = usersRoute();
  const cases = [
    ['', 1, 0], ['?page=2', 2, 20], ['?page=3&search=bo', 3, 40], ['?page=abc', 1, 0], ['?page=-5', 1, 0],
    ['?page=0', 1, 0], ['?page=2.9', 2, 20], ['?page=1;DROP', 1, 0], ['?page=1e12', 100000, 1999980], ['?page=Infinity', 1, 0],
  ];
  for (const [query, page, offset] of cases) {
    route.queries.length = 0;
    const response = await route.get(query);
    assert.equal(response.status, 200, query);
    const body = await response.json();
    assert.deepEqual(Object.keys(body), ['users', 'total', 'totalPages', 'page', 'rolesActive'], query);
    assert.equal(body.page, page, query);
    assert.equal(body.total, 45);
    assert.equal(body.totalPages, 3);
    const [list] = route.queries;
    assert.ok(list.sql.endsWith(`LIMIT 20 OFFSET ${offset}`), list.sql);
    assert.deepEqual(list.params, query.includes('search') ? ['%bo%', '%bo%', '%bo%'] : [], query);
  }
});

test('mysql2 is a runtime dependency', () => {
  const pkg = JSON.parse(source('package.json'));
  assert.ok(pkg.dependencies.mysql2);
  assert.ok(!pkg.devDependencies.mysql2);
});

test('the offer and deal pages write the overview and the redemption box once', () => {
  for (const [file, title] of [['app/offers/[slug]/page.tsx', 'Offer'], ['app/deals/[slug]/page.tsx', 'Deal']]) {
    const text = source(file);
    const count = (pattern) => (text.match(pattern) || []).length;
    assert.equal(count(new RegExp(`${title} Overview\\s*</h3>`, 'g')), 1, `${file}: overview`);
    assert.equal(count(/>Redemption<\/h3>/g), 1, `${file}: redemption`);
    assert.equal(count(new RegExp(`>Related ${title}s</h3>`, 'g')), 0, `${file}: related box`);
    assert.equal(count(new RegExp(`<${title}Card `, 'g')), 1, `${file}: related cards`);
  }
});

test('the brand is written RafDeals', () => {
  const found = [];
  const walk = (folder) => {
    for (const entry of fs.readdirSync(path.join(root, folder), { withFileTypes: true })) {
      const file = `${folder}/${entry.name}`;
      if (entry.isDirectory()) walk(file);
      else if (/\.tsx?$/.test(file) && /RAFDeals|Rafdeals|Raf Deals|RAF Deals/.test(source(file))) found.push(file);
    }
  };
  ['app', 'components'].forEach(walk);
  assert.deepEqual(found, []);
});

test('the item and blog pages name the RafDeals team, and the 404 page speaks of offers and deals', () => {
  for (const file of [
    'app/offers/[slug]/page.tsx', 'app/offers/[slug]/AuthorSection.tsx',
    'app/deals/[slug]/page.tsx', 'app/deals/[slug]/AuthorSection.tsx',
    'app/blog/[slug]/page.tsx', 'app/blog/[slug]/AuthorSection.tsx',
  ]) {
    assert.match(source(file), /RafDeals Team/, file);
  }
  // the old name, also as an email address, is gone from every page and component
  const old = [];
  const walk = (folder) => {
    for (const entry of fs.readdirSync(path.join(root, folder), { withFileTypes: true })) {
      const file = `${folder}/${entry.name}`;
      if (entry.isDirectory()) walk(file);
      else if (/\.tsx?$/.test(file) && /earnmoney/i.test(source(file))) old.push(file);
    }
  };
  ['app', 'components'].forEach(walk);
  assert.deepEqual(old, []);
  assert.doesNotMatch(source('app/not-found.tsx'), /money-making/);
  assert.match(source('app/not-found.tsx'), /offer or deal/);
});
