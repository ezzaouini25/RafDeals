// List, related-item, search and review queries: explicit columns, bounded results,
// and no private columns from comments_testimonials.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

function load(rows = [{ id: 1, slug: 's' }]) {
  const statements = [];
  const db = {
    execute: async (sql, params = []) => {
      if (/information_schema/.test(sql)) return [[]]; // the one-time question about new offer and deal columns: none here, and not counted
      statements.push({ sql: sql.replace(/\s+/g, ' ').trim(), params: [...params] });
      return [rows];
    },
  };
  const queries = loadTs('lib/queries.ts', { react: { cache: (fn) => fn }, './db': { __esModule: true, default: db } });
  return { queries, statements, db };
}

// A SELECT list must not take every column or the whole content column.
function assertLight(sql) {
  assert.doesNotMatch(sql, /SELECT \*|\b\w\.\*/, sql);
  assert.doesNotMatch(sql.replace(/LEFT\(\w\.content, \d+\) AS content/g, '').split(' FROM ')[0], /\bcontent\b/, sql);
}

const LISTS = [
  ['getAllOffers', []], ['getAllDeals', []], ['getAllArticles', []],
  ['getFeaturedOffers', [6]], ['getFeaturedDeals', [6]], ['getLatestArticles', [9]],
  ['getOffersByCategorySlug', ['c']], ['getDealsByCategorySlug', ['c']], ['getArticlesByCategorySlug', ['c']],
];

for (const [name, args] of LISTS) {
  test(`${name}: explicit columns, no full content, keeps slug and updated_at`, async () => {
    const { queries, statements } = load();
    await queries[name](...args);
    assertLight(statements[0].sql);
    assert.match(statements[0].sql, /\w\.slug/);
    assert.match(statements[0].sql, /\w\.updated_at/);
  });
}

for (const name of ['getReviewsByOfferId', 'getReviewsByDealId', 'getCommentsByArticleSlug']) {
  test(`${name}: only public comment columns`, async () => {
    const { queries, statements } = load([{ id: 1 }]);
    await queries[name](name === 'getCommentsByArticleSlug' ? 'slug' : 5);
    const sql = statements.at(-1).sql;
    assert.match(sql, /^SELECT id, author_name, content, rating, created_at FROM comments_testimonials/);
  });
}

test('related offers and deals: one query, not the current item, three rows', async () => {
  const { queries, statements } = load();
  await queries.getRelatedOffers(7);
  await queries.getRelatedDeals(8);
  assert.equal(statements.length, 2);
  for (const { sql } of statements) {
    assertLight(sql);
    assert.match(sql, /\w\.id <> \? .*ORDER BY .* LIMIT 3$/);
  }
  assert.deepEqual(statements.map((s) => s.params), [[7], [8]]);
});

test('related offers keep the same-type rule when the offer has a type', async () => {
  const { queries, statements } = load();
  await queries.getRelatedOffers(7, 'survey');
  await queries.getRelatedOffers(7, null);
  assert.match(statements[0].sql, /o\.type = \?/);
  assert.deepEqual(statements[0].params, [7, 'survey']);
  assert.match(statements[1].sql, /o\.type IS NULL/);
});

test('related items of an article: ranked by shared words, three per kind', async () => {
  const { queries, statements } = load();
  const article = { id: 3, title: 'Best cashback_apps for travel', description: 'Earn money with banks' };
  await queries.getRelatedForArticle(article);
  assert.equal(statements.length, 3);
  for (const { sql } of statements) {
    assertLight(sql);
    assert.match(sql, /LIKE \?.*LIMIT 3$/);
  }
  const [articles, offers] = statements;
  assert.match(articles.sql, /a\.id <> \?/);
  assert.equal(articles.params[0], 3);
  assert.ok(offers.params.includes('%travel%'));
  assert.ok(offers.params.includes('%cashback\\_apps%'), 'LIKE wildcards are escaped');
  assert.ok(!offers.params.includes('%best%'), 'common words are ignored');
});

test('search: LIKE with LIMIT 20 per table, input escaped, no full-table load', async () => {
  const { queries, statements } = load();
  await queries.searchContent('  100% bank_bonus ');
  assert.equal(statements.length, 3);
  for (const { sql, params } of statements) {
    assertLight(sql);
    assert.match(sql, /LIKE \?.*LIMIT 20$/);
    assert.ok(params.includes('%100\\% bank\\_bonus%'));
    assert.ok(params.includes('%bank\\_bonus%'));
  }
});

test('search: an empty query runs nothing', async () => {
  const { queries, statements } = load();
  const result = await queries.searchContent('   ');
  assert.equal(statements.length, 0);
  assert.equal(result.offers.length + result.deals.length + result.articles.length, 0);
});

test('public offers endpoint: no content, at most 50 rows, cache header', async () => {
  const statements = [];
  const db = { execute: async (sql) => { if (/information_schema/.test(sql)) return [[]]; statements.push(sql.replace(/\s+/g, ' ').trim()); return [[]]; } };
  const { GET } = loadTs('app/api/public/offers/route.ts', { '@/lib/db': { __esModule: true, default: db } });
  const response = await GET({ nextUrl: new URL('https://rafdeals.test/api/public/offers') });
  assertLight(statements[0]);
  assert.doesNotMatch(statements[0], /\.content/);
  assert.match(statements[0], /LIMIT 50$/);
  assert.equal(response.headers.get('cache-control'), 'public, s-maxage=300, stale-while-revalidate=600');
});

test('homepage passes LatestBlog only what its cards show', () => {
  const page = fs.readFileSync(path.join(root, 'app/page.tsx'), 'utf8');
  assert.match(page, /<LatestBlog articles=\{blogCards\}/);
  const { toBlogSlide } = loadTs('lib/listing.ts');
  const slide = toBlogSlide({
    slug: 's', title: 't', description: 'd', cover_image: 'c', created_at: 'now',
    category_name: 'Money', author_name: 'A', content: 'long', id: 9,
  });
  assert.deepEqual(Object.keys(slide).sort(),
    ['author_name', 'category', 'cover_image', 'created_at', 'excerpt', 'slug', 'title']);
});
