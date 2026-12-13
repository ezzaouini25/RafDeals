// Run: node --test scripts/tests/sitemap.test.mjs
//
// The sitemap reads only a few columns, gives real dates, and leaves thin categories out.

import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './load-ts.mjs';

const day = (text) => new Date(`${text}T10:00:00Z`);
const TABLES = {
  offers: [
    { slug: 'o1', updated_at: day('2026-03-01'), category_id: 1 },
    { slug: 'o2', updated_at: null, category_id: 1 },
    { slug: 'o3', updated_at: day('2026-03-02'), category_id: 1 },
    { slug: 'o4', updated_at: day('2026-01-02'), category_id: 2, last_checked_at: day('2026-05-05') },
  ],
  deals: [{ slug: 'd1', updated_at: day('2026-04-01'), category_id: 1 }],
  articles: [{ slug: 'a1', updated_at: day('2026-02-01'), category_id: null }],
  legal_pages: [{ slug: 'terms-of-service', updated_at: day('2026-01-01') }],
};
const category = (id, slug) => ({ id, slug, name: slug, for_offers: 1, for_deals: 1, for_articles: 1, has_offers: 1, has_deals: 1, has_articles: 1 });
const CATEGORIES = [category(1, 'cashback'), category(2, 'travel')];

function load() {
  const queries = [];
  const pool = {
    down: false,
    execute: async (sql) => {
      if (/information_schema/.test(sql)) return [[]]; // the one-time question about new offer and deal columns: none here, and not counted
      queries.push(sql.replace(/\s+/g, ' ').trim());
      if (pool.down) throw new Error('database is down');
      if (/FROM categories/.test(sql)) return [CATEGORIES];
      return [TABLES[sql.match(/FROM (\w+)/)[1]]];
    },
  };
  const lib = loadTs('lib/queries.ts', { react: { cache: (fn) => fn }, './db': { __esModule: true, default: pool } });
  const sitemap = loadTs('app/sitemap.ts', { '@/lib/queries': lib }).default;
  return { sitemap, queries, pool };
}

test('the public pages on the apex domain, each with its last real change or no date', async () => {
  const { sitemap } = load();
  const entries = await sitemap();
  assert.ok(entries.every((e) => e.url.startsWith('https://rafdeals.com') && !e.url.endsWith('/') && !e.url.includes('?')));
  const dates = Object.fromEntries(entries.map((e) => [e.url.replace('https://rafdeals.com', '') || '/', e.lastModified?.toISOString().slice(0, 10) ?? null]));
  assert.deepEqual(dates, {
    '/': '2026-05-05',
    '/offers': '2026-05-05',
    '/deals': '2026-04-01',
    '/blog': '2026-02-01',
    '/guide': null,
    '/contact': null,
    '/legal': null,
    '/offers/category/cashback': '2026-03-02', // three offers; deals and travel have fewer
    '/offers/o1': '2026-03-01',
    '/offers/o2': null,
    '/offers/o3': '2026-03-02',
    '/offers/o4': '2026-05-05', // checked after the last edit
    '/deals/d1': '2026-04-01',
    '/blog/a1': '2026-02-01',
    '/legal/terms-of-service': '2026-01-01',
  });
});

test('only light columns are read, in five queries', async () => {
  const { sitemap, queries } = load();
  await sitemap();
  assert.equal(queries.length, 5);
  for (const sql of queries.filter((q) => !/FROM categories/.test(q))) assert.match(sql, /^SELECT slug, updated_at(, category_id)? FROM \w+ WHERE/);
});

test('a failed query throws, so the old sitemap stays', async () => {
  const { sitemap, pool } = load();
  pool.down = true;
  await assert.rejects(sitemap, /database is down/);
});
