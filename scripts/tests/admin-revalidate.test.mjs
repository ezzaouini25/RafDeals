// Run: node --test scripts/tests/admin-revalidate.test.mjs
//
// Public pages are cached. Every admin handler that changes data must refresh them.
// Two checks: no write handler forgets a refresh call, and each handler really makes
// the expected calls when it succeeds (fake database, spies on next/cache).

import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { loadTs, root } from './load-ts.mjs';
import { fakeGuard } from './fake-guard.mjs';

const { NextRequest } = createRequire(path.join(root, 'package.json'))('next/server');

// Handlers that change nothing a public page shows.
const EXCEPTIONS = {
  'auth/login POST': 'signs in; changes no content',
  'auth/logout POST': 'signs out; changes no content',
  'contacts/read POST': 'marks a contact message as read (admin only)',
  'contacts DELETE': 'contact messages are not shown on any page',
  'members/read POST': 'marks an item as read (admin only)',
  'notifications/read POST': 'marks a notification as read (admin only)',
  'subscriptions/read POST': 'marks subscriptions as read (admin only)',
  'subscriptions DELETE': 'subscriber list is not public',
  'suspend DELETE': 'removes a form block; not part of any page',
  'suspend PATCH': 'extends a form block; not part of any page',
  'users POST': 'admin accounts are not shown publicly',
  'users PUT': 'admin accounts are not shown publicly',
  'users DELETE': 'admin accounts are not shown publicly',
  'users PATCH': 'admin accounts are not shown publicly',
  'upload POST': 'stores a file; no page uses it until the item is saved',
  'media/delete DELETE': 'deletes a file; a refresh would not change any page',
  'legal-pages/cleanup-images POST': 'deletes unused files only',
};

const adminDir = path.join(root, 'app', 'api', 'admin');
const routeFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? routeFiles(path.join(dir, entry.name)) : entry.name === 'route.ts' ? [path.join(dir, entry.name)] : []);

// Names that refresh the cache in this file: next/cache functions and lib/revalidate helpers.
function refreshNames(source) {
  const names = new Set();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const from = statement.moduleSpecifier.text;
    for (const item of statement.importClause?.namedBindings?.elements ?? []) {
      if (from === '@/lib/revalidate' || (from === 'next/cache' && /^revalidate(Path|Tag)$/.test(item.name.text))) {
        names.add(item.name.text);
      }
    }
  }
  return names;
}

function writeHandlers() {
  return routeFiles(adminDir).flatMap((file) => {
    const route = path.relative(adminDir, path.dirname(file)).replace(/\\/g, '/');
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const names = refreshNames(source);
    return source.statements
      .filter((node) => ts.isFunctionDeclaration(node) && /^(POST|PUT|PATCH|DELETE)$/.test(node.name?.text ?? ''))
      .map((node) => {
        let refreshes = false;
        const visit = (child) => {
          if (ts.isCallExpression(child) && ts.isIdentifier(child.expression) && names.has(child.expression.text)) refreshes = true;
          ts.forEachChild(child, visit);
        };
        visit(node);
        return { name: `${route} ${node.name.text}`, refreshes };
      });
  });
}

test('every admin write handler refreshes the cache or is a documented exception', () => {
  const missing = writeHandlers().filter((h) => !h.refreshes && !(h.name in EXCEPTIONS)).map((h) => h.name);
  assert.deepEqual(missing, [], `no cache refresh in: ${missing.join(', ')}`);
});

test('the exception list has no stale entries', () => {
  const names = new Set(writeHandlers().map((h) => h.name));
  assert.deepEqual(Object.keys(EXCEPTIONS).filter((name) => !names.has(name)), []);
});

// ------------------------------------------------------------------ behaviour

let calls = [];
const execute = async (sql) => {
  if (/^\s*SELECT/i.test(sql)) {
    if (/\b(slug|name|username|email)\s*=\s*\?/i.test(sql)) return [[]]; // "already used?" checks
    if (/COUNT\(/i.test(sql)) return [[{ count: 0, total: 0 }]];
    return [[{ id: 1, slug: 'old-slug', name: 'n', title: 't', content: '', picture: null, cover_image: null, image_path: null, views: 0, clicks: 0, password: 'x' }]];
  }
  return [{ affectedRows: 1, insertId: 5 }];
};
const pool = { execute, query: execute };
const fakes = {
  'next/cache': {
    revalidatePath: (target, type) => calls.push(type ? `${target} (${type})` : target),
    revalidateTag: (tag) => calls.push(`tag:${tag}`),
  },
  'next/headers': { cookies: async () => ({ get: () => ({ value: 'token' }) }) },
  '@/lib/db': { __esModule: true, default: pool },
  '@/lib/mysql': { getMysqlPool: () => pool, isDbConfigured: () => true, getDbConfig: () => ({}) },
  '@/lib/admin-guard': fakeGuard('admin'),
  '@vercel/blob': { put: async () => ({ url: '' }), del: async () => {}, list: async () => ({ blobs: [] }) },
};

const json = (body) => ({ body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
const form = (fields) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return { body: data };
};

const ITEM = { id: '1', title: 'Title', slug: 'new-slug', content: '<p>x</p>', offer_link: 'https://example.invalid' };
const page = (p) => `${p} (page)`;
const OFFERS = ['tag:categories', '/', '/offers', page('/offers/[slug]'), page('/offers/category/[categorySlug]'), page('/blog/[slug]'), '/sitemap.xml'];
const DEALS = ['tag:categories', '/', '/deals', page('/deals/[slug]'), page('/deals/category/[categorySlug]'), page('/blog/[slug]'), '/sitemap.xml'];
const ARTICLES = ['tag:categories', '/', '/blog', page('/blog/[slug]'), page('/blog/category/[categorySlug]'), '/sitemap.xml'];
const SITE = ['/ (layout)'];
const MODERATION = ['/', page('/offers/[slug]'), page('/deals/[slug]'), page('/blog/[slug]')];

const CASES = [];
const add = (route, method, request, expected, query = '') => CASES.push({ route, method, request, expected, query });
for (const [route, expected] of [['offers', OFFERS], ['offers/new', OFFERS], ['deals', DEALS], ['articles', ARTICLES], ['articles/new', ARTICLES]]) {
  add(route, 'POST', form(ITEM), expected);
  add(route, 'PUT', form(ITEM), expected);
  add(route, 'DELETE', json({ id: 1 }), expected);
}
add('offers/edit', 'PUT', form(ITEM), OFFERS);
add('deals/edit', 'PUT', form(ITEM), DEALS);
add('articles/edit', 'PUT', form(ITEM), ARTICLES);

const category = { name: 'Name', slug: 'name', for_offers: true };
add('categories', 'POST', json(category), ['tag:site-shell', 'tag:categories', ...SITE]);
add('categories', 'PUT', json(category), ['tag:site-shell', 'tag:categories', ...SITE], '?id=1');
add('categories', 'DELETE', {}, ['tag:site-shell', 'tag:categories', ...SITE], '?id=1');
const legal = { id: 1, title: 'T', slug: 't', content: 'c', is_published: true };
for (const method of ['POST', 'PUT', 'DELETE']) add('legal-pages', method, json(legal), ['tag:site-shell', 'tag:legal-pages', ...SITE]);
const script = { id: 1, name: 'n', placement: 'head_close', raw_code: '<script></script>' };
for (const method of ['POST', 'PUT', 'DELETE']) add('header-scripts', method, json(script), ['tag:site-shell', 'tag:header-scripts', ...SITE]);
add('authors', 'POST', form({ name: 'n' }), SITE);
add('authors', 'PUT', form({ name: 'n' }), SITE, '?id=1');
add('authors', 'DELETE', {}, SITE, '?id=1');

const banner = { id: 1, name: 'n', size: '300x250', code: '<i></i>', ad_data: '<i></i>' };
for (const route of ['sponsors', 'advertisements']) {
  for (const method of ['POST', 'PUT', 'DELETE']) add(route, method, json(banner), ['tag:ads']);
}
add('ads', 'POST', json({ name: 'n' }), ['tag:ads']);
add('ads', 'PUT', json({ id: 1, name: 'n' }), ['tag:ads']);
add('ads', 'DELETE', {}, ['tag:ads'], '?id=1');

add('counters', 'PUT', json({ id: 1, total_offers: 2 }), ['/']);
add('settings', 'PUT', form({ name: 'n' }), ['/']);
add('reviews', 'PUT', json({ id: 1, is_approved: true }), MODERATION);
add('reviews', 'PUT', json({ id: 1, is_approved: false }), MODERATION);
add('testimonials', 'DELETE', json({ id: 1 }), MODERATION);
for (const action of ['approve', 'disapprove', 'delete']) {
  add('members/action', 'POST', json({ id: 1, action }), MODERATION);
  add('notifications/action', 'POST', json({ id: 1, action, type: 'review' }), MODERATION);
}

for (const { route, method, request, expected, query } of CASES) {
  const label = `${method} ${route}${request.body?.length && /"action":"(\w+)"/.test(request.body) ? ` (${/"action":"(\w+)"/.exec(request.body)[1]})` : ''}`;
  test(`${label} refreshes the public pages`, async () => {
    const handler = loadTs(`app/api/admin/${route}/route.ts`, fakes)[method];
    calls = [];
    const response = await handler(new NextRequest(`http://localhost/api/admin/${route}${query}`, { method, ...request }));
    const text = await response.text();
    assert.ok(response.status < 300, `${response.status} ${text}`);
    const missing = expected.filter((item) => !calls.includes(item));
    assert.deepEqual(missing, [], `missing refresh; got [${calls.join(', ')}]`);
  });
}

test('a rejected request refreshes nothing', async () => {
  const handler = loadTs('app/api/admin/offers/route.ts', fakes).POST;
  calls = [];
  const response = await handler(new NextRequest('http://localhost/api/admin/offers', { method: 'POST', ...form({ title: 'only a title' }) }));
  assert.equal(response.status, 400);
  assert.deepEqual(calls, []);
});

test('deleting a contact message refreshes nothing', async () => {
  const handler = loadTs('app/api/admin/notifications/action/route.ts', fakes).POST;
  calls = [];
  await handler(new NextRequest('http://localhost/x', { method: 'POST', ...json({ id: 1, action: 'delete', type: 'contact' }) }));
  assert.deepEqual(calls, []);
});

// ---------------------------------------------------- public forms (server actions)

const actionFakes = (queries) => ({
  ...fakes,
  '@/lib/db': {
    __esModule: true,
    default: {
      execute: async (sql, params) => {
        queries.push(sql);
        if (/SELECT slug FROM (offers|deals)/.test(sql)) return [[{ slug: 'my-item' }]];
        if (/^\s*SELECT/i.test(sql)) return [[]];
        return [{ affectedRows: 1, insertId: 5 }];
      },
    },
  },
  'next/headers': { headers: async () => ({ get: () => null }) },
  '@/lib/queries': { checkBlockStatus: async () => ({ blocked: false }) },
});

const formData = (fields) => form(fields).body;

for (const [field, section] of [['offerId', 'offers'], ['dealId', 'deals']]) {
  test(`a new ${section} review refreshes the page by its slug, not its number`, async () => {
    const { submitReview } = loadTs('app/actions/review.ts', actionFakes([]));
    calls = [];
    const result = await submitReview(formData({ [field]: '7', author_name: 'Ann', author_email: 'ann@example.invalid', content: 'A long enough review', rating: '5' }));
    assert.equal(result.success, true);
    assert.ok(calls.includes(`/${section}/my-item`), calls.join(', '));
    assert.ok(!calls.includes(`/${section}/7`), calls.join(', '));
  });
}

test('a new testimonial does not refresh a page that does not exist', async () => {
  const { submitTestimonial } = loadTs('app/actions/testimonial.ts', actionFakes([]));
  calls = [];
  const result = await submitTestimonial(formData({ name: 'Ann', gender: 'female', occupation: 'tester', message: 'Great site', rating: '5', payoutAmount: '$5', payoutType: 'Cashback' }));
  assert.equal(result.success, true);
  assert.deepEqual(calls, ['/']);
});
