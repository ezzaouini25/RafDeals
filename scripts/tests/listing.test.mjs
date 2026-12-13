// Filtering and paging of the blog and category pages (now done in the browser), the light
// card data they receive, and the single query per type behind blog embeds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './load-ts.mjs';

const listing = () => loadTs('lib/listing.ts');
const plain = (value) => JSON.parse(JSON.stringify(value));

const item = (id, extra = {}) => ({
  id, title: `Item ${id}`, created_at: `2026-01-0${id}`, views: 0, rating: 0, payout_amount: null,
  description: null, meta_keywords: null, category: null, ...extra,
});

test('card data carries a short excerpt instead of the content', () => {
  const { toOfferCard, toArticleCard } = listing();
  const row = {
    id: 1, title: 'T', slug: 's', content: `<h2>Head</h2><p>${'word '.repeat(500)}</p>`,
    offer_link: 'https://x.test', meta_title: 'm', author_bio: 'bio', category: { name: 'C', slug: 'c', id: 3 },
  };
  const card = toOfferCard(row);
  assert.ok(card.content.startsWith('Headword word'));
  assert.equal(card.content.length, 101);
  assert.equal(card.offer_link, undefined);
  assert.equal(card.author_bio, undefined);
  assert.deepEqual(plain(card.category), { name: 'C', slug: 'c' });
  assert.equal(toArticleCard(row).content, undefined);
});

test('excerpt ignores a tag cut off at the end', () => {
  const { excerpt } = listing();
  assert.equal(excerpt('<p>Hello</p><img src="/a.png'), 'Hello');
  assert.equal(excerpt(null), null);
});

test('query string is read with safe defaults', () => {
  const { readListingParams } = listing();
  assert.deepEqual(plain(readListingParams(new URLSearchParams())), { search: '', category: 'all', sort: 'newest', page: 1 });
  assert.deepEqual(plain(readListingParams(new URLSearchParams('search=a&category=b&sort=oldest&page=3'))),
    { search: 'a', category: 'b', sort: 'oldest', page: 3 });
  assert.equal(readListingParams(new URLSearchParams('page=abc')).page, 1);
  assert.equal(readListingParams(new URLSearchParams('page=-4')).page, 1);
});

test('search, category, sort and pagination', () => {
  const { filterListing } = listing();
  const items = [
    item(1, { title: 'Alpha bank', views: 5, payout_amount: '$10', category: { slug: 'money' } }),
    item(2, { description: 'a BANK bonus', views: 9, payout_amount: '$2.50' }),
    item(3, { meta_keywords: 'bank', views: 1, payout_amount: null }),
    item(4, { title: 'Other' }),
  ];
  const ids = (params, options) => filterListing(items, { search: '', category: 'all', sort: 'newest', page: 1, ...params }, options)
    .visible.map((i) => i.id);
  assert.deepEqual(ids({}), [4, 3, 2, 1]);
  assert.deepEqual(ids({ sort: 'oldest' }), [1, 2, 3, 4]);
  assert.deepEqual(ids({ sort: 'popular' }), [2, 1, 3, 4]);
  assert.deepEqual(ids({ sort: 'price-high' }), [1, 2, 3, 4]);
  assert.deepEqual(ids({ sort: 'price-low' }), [3, 4, 2, 1]);
  assert.deepEqual(ids({ search: 'bank' }), [2, 1]);
  assert.deepEqual(ids({ search: 'bank' }, { searchKeywords: true }), [3, 2, 1]);
  assert.deepEqual(ids({ category: 'money' }), [1]);
  assert.deepEqual(ids({ page: 2 }, { perPage: 3 }), [1]);
  assert.deepEqual(items.map((i) => i.id), [1, 2, 3, 4], 'the input list is not reordered');
});

// ------------------------------------------------------------------ blog embeds
function loadQueries() {
  const statements = [];
  const db = {
    execute: async (sql, params = []) => {
      statements.push({ sql: sql.replace(/\s+/g, ' ').trim(), params: [...params] });
      return [[{ id: 7, slug: 'by-slug' }, { id: 12, slug: 'by-id' }]];
    },
  };
  const queries = loadTs('lib/queries.ts', { react: { cache: (fn) => fn }, './db': { __esModule: true, default: db } });
  return { queries, statements };
}

for (const [name, table] of [['getOffersByRefs', 'offers'], ['getDealsByRefs', 'deals']]) {
  test(`${name}: one query for all embeds, matched by slug or id`, async () => {
    const { queries, statements } = loadQueries();
    const found = await queries[name](['by-slug', '12', 'missing', 'by-slug']);
    // The column check runs once per server and is not part of the embed query
    const embeds = statements.filter((s) => !s.sql.includes('information_schema'));
    assert.equal(embeds.length, 1);
    assert.match(embeds[0].sql, new RegExp(`FROM ${table} .*slug IN \\(\\?, \\?\\) OR \\w\\.id IN \\(\\?\\)`));
    assert.deepEqual(embeds[0].params, ['by-slug', 'missing', 12]);
    assert.equal(found.get('by-slug').id, 7);
    assert.equal(found.get('12').id, 12);
    assert.equal(found.get('missing'), undefined);
  });

  test(`${name}: no query when the article has no embed of that type`, async () => {
    const { queries, statements } = loadQueries();
    assert.equal((await queries[name]([])).size, 0);
    assert.equal(statements.length, 0);
  });
}
