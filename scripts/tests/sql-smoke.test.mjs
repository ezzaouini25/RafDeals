// Runs the public read queries against an in-memory SQLite database. It is not MySQL, but
// it catches a wrong column or table name, a broken join and a placeholder count that does
// not match. The columns are the ones the admin routes write and read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { loadTs } from './load-ts.mjs';

const ITEM = `id INTEGER PRIMARY KEY, title, slug, content, cover_image, offer_link, category_id, author_id,
  payout_amount, pay_name, brand_name, rating, withdraw_method, country, verified_date, meta_title,
  meta_description, meta_keywords, is_active, is_boosted, views, clicks, created_at, updated_at`;

const SCHEMA = `
  CREATE TABLE offers (${ITEM});
  CREATE TABLE deals (${ITEM});
  CREATE TABLE articles (id INTEGER PRIMARY KEY, title, slug, description, content, cover_image, category_id,
    author_id, read_time, views, meta_title, meta_description, meta_keywords, is_active, is_boosted,
    created_at, updated_at);
  CREATE TABLE categories (id INTEGER PRIMARY KEY, name, slug, for_offers, for_deals, for_articles, type, is_active);
  CREATE TABLE authors (id INTEGER PRIMARY KEY, name, picture, bio, is_active);
  CREATE TABLE comments_testimonials (id INTEGER PRIMARY KEY, article_id, offer_id, deal_id, type, author_name,
    author_email, gender, occupation, content, rating, payout_amount, payout_type, image_path, is_approved,
    ip_address, device_fingerprint, created_at);
  CREATE TABLE sponsors (id INTEGER PRIMARY KEY, name, size, code, is_active, is_boosted, impressions, clicks);
  CREATE TABLE advertisements (id INTEGER PRIMARY KEY, name, ad_data, size, is_active);

  INSERT INTO categories VALUES (1, 'Banking', 'banking', 1, 1, 1, 'offers', 1);
  INSERT INTO authors VALUES (1, 'Ann', NULL, NULL, 1);
  INSERT INTO offers (id, title, slug, content, category_id, author_id, is_active, is_boosted, created_at, updated_at)
    VALUES (1, 'Bank bonus', 'bank-bonus', '<p>Open an account</p>', 1, 1, 1, 0, '2026-01-01', '2026-01-02'),
           (2, 'Travel card', 'travel-card', '<p>Points on flights</p>', 1, 1, 1, 0, '2026-01-03', '2026-01-04');
  INSERT INTO deals SELECT * FROM offers;
  INSERT INTO articles (id, title, slug, description, content, category_id, author_id, is_active, is_boosted, created_at)
    VALUES (1, 'How bank bonuses work', 'bank-guide', 'Guide', 'Body', 1, 1, 1, 0, '2026-01-01'),
           (2, 'Travel points', 'travel-guide', 'Cards', 'About a bank', 1, 1, 1, 0, '2026-01-02');
`;

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.function('left', (text, length) => (text === null ? null : String(text).slice(0, length)));
  sqlite.exec(SCHEMA);
  const db = {
    execute: async (sql, params = []) => {
      // MySQL's LIKE uses backslash escapes by default; SQLite needs it spelled out.
      const adapted = sql.replace(/LIKE \?/g, "LIKE ? ESCAPE '\\'");
      return [sqlite.prepare(adapted).all(...params)];
    },
  };
  return { __esModule: true, default: db };
}

const react = { cache: (fn) => fn };
const queries = () => loadTs('lib/queries.ts', { react, './db': database() });
const ids = (rows) => rows.map((row) => row.id);

test('list, category, detail, embed and related queries run', async () => {
  const q = queries();
  assert.equal((await q.getAllOffers()).length, 2);
  assert.equal((await q.getAllDeals()).length, 2);
  assert.equal((await q.getAllArticles()).length, 2);
  assert.equal((await q.getFeaturedOffers(6)).length, 2);
  assert.equal((await q.getFeaturedDeals(6)).length, 2);
  assert.equal((await q.getLatestArticles(9))[0].author_name, 'Ann');
  assert.equal((await q.getOffersByCategorySlug('banking')).length, 2);
  assert.equal((await q.getDealsByCategorySlug('banking')).length, 2);
  assert.equal((await q.getArticlesByCategorySlug('banking')).length, 2);
  assert.equal((await q.getOfferBySlug('bank-bonus')).id, 1);
  assert.equal((await q.getDealBySlug('bank-bonus')).id, 1);
  assert.equal((await q.getArticleBySlug('bank-guide')).id, 1);
  assert.equal((await q.getOffersByRefs(['travel-card', '1'])).size, 2);
  assert.equal((await q.getDealsByRefs(['travel-card'])).size, 1);
  assert.deepEqual(ids(await q.getRelatedOffers(1)), [2]);
  assert.deepEqual(ids(await q.getRelatedDeals(2)), [1]);
});

test('related items of an article are ranked by shared words', async () => {
  const related = await queries().getRelatedForArticle({ id: 1, title: 'How bank bonuses work', description: 'Guide' });
  assert.deepEqual(ids(related.articles), [2]);
  assert.deepEqual(ids(related.offers), [1, 2]);
  assert.deepEqual(ids(related.deals), [1, 2]);
});

test('search finds by title and body, and treats % and _ as text', async () => {
  const q = queries();
  const bank = await q.searchContent('bank');
  assert.deepEqual([ids(bank.offers), ids(bank.deals), ids(bank.articles)], [[1], [2, 1], [2, 1]]); // deals also match their category name
  assert.deepEqual(ids((await q.searchContent('flights')).offers), [2]);
  assert.deepEqual(ids((await q.searchContent('Travel Card')).offers), [2]);
  const wildcard = await q.searchContent('%%');
  assert.equal(wildcard.offers.length + wildcard.deals.length + wildcard.articles.length, 0);
});

test('comments, testimonials and ads queries run', async () => {
  const q = queries();
  assert.deepEqual([...(await q.getReviewsByOfferId(1))], []);
  assert.deepEqual([...(await q.getReviewsByDealId(1))], []);
  assert.deepEqual([...(await q.getCommentsByArticleSlug('bank-guide'))], []);
  assert.deepEqual([...(await q.getApprovedTestimonials())], []);
  const ads = loadTs('lib/ads.ts', {
    'server-only': {}, react, 'next/cache': { unstable_cache: (fn) => fn }, './db': database(),
  });
  const error = console.error;
  let failed = false;
  console.error = () => { failed = true; };
  await ads.getSponsors('blog');
  await ads.getAds('home');
  console.error = error;
  assert.equal(failed, false);
});

test('public offers endpoint query runs with its filters', async () => {
  const { GET } = loadTs('app/api/public/offers/route.ts', { '@/lib/db': database() });
  const response = await GET({ nextUrl: new URL('https://rafdeals.test/api/public/offers?category=banking&sort=oldest') });
  assert.equal(response.status, 200);
  const { offers } = await response.json();
  assert.deepEqual(ids(offers), [1, 2]);
  assert.equal('content' in offers[0], false);
});
