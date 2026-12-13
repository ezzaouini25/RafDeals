// The site shell (header, footer, injected scripts) must survive a failing database:
// a good cached value stays, and empty arrays appear only when nothing is cached.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

// Behaves like Next's unstable_cache: serve the entry while fresh; when stale, run the
// callback, and if it throws keep serving the old entry. With no entry the error escapes.
function fakeUnstableCache() {
  const entries = new Map();
  const calls = [];
  const unstable_cache = (callback, keyParts, options) => {
    calls.push({ keyParts, options });
    const key = keyParts.join('|');
    return async () => {
      const entry = entries.get(key);
      if (entry && !entry.stale) return JSON.parse(entry.body);
      try {
        const result = await callback();
        entries.set(key, { body: JSON.stringify(result), stale: false });
        return result;
      } catch (error) {
        if (entry) return JSON.parse(entry.body);
        throw error;
      }
    };
  };
  const expire = () => entries.forEach((entry) => { entry.stale = true; });
  return { unstable_cache, expire, calls };
}

function fakeDb() {
  const db = {
    down: false,
    queries: [],
    execute: async (sql) => {
      db.queries.push(sql);
      if (db.down) throw new Error('connect ECONNREFUSED');
      if (/FROM categories/.test(sql)) {
        return [[
          { id: 1, name: 'Banking', for_offers: 1, for_deals: 0, for_articles: 0, has_offers: 1 },
          { id: 2, name: 'Games', for_offers: 0, for_deals: 1, for_articles: 1, has_deals: 1 },
        ]];
      }
      if (/FROM legal_pages/.test(sql)) return [[{ slug: 'privacy', title: 'Privacy' }]];
      if (/FROM header_scripts/.test(sql)) return [[{ id: 7, placement: 'head_open', raw_code: '<!--a-->' }]];
      return [[]];
    },
  };
  return db;
}

function load() {
  const db = fakeDb();
  const cacheStub = fakeUnstableCache();
  // React's cache() dedupes per request; calling through is enough for these tests.
  const react = { cache: (fn) => fn };
  const dbModule = { __esModule: true, default: db };
  const queries = loadTs('lib/queries.ts', { react, './db': dbModule });
  const headerScripts = loadTs('lib/header-scripts.ts', { react, './db': dbModule, 'server-only': {} });
  const shell = () =>
    loadTs('lib/site-shell.ts', {
      react,
      'server-only': {},
      'next/cache': { unstable_cache: cacheStub.unstable_cache },
      './queries': queries,
      './header-scripts': headerScripts,
    });
  return { db, cacheStub, queries, headerScripts, shell };
}

test('site shell: loads the three parts, tagged site-shell for one hour', async () => {
  const { shell, cacheStub } = load();
  const result = await shell().getSiteShell();
  assert.equal(result.categories.length, 2);
  assert.equal(result.footerLegalPages.length, 1);
  assert.equal(result.headerScripts.length, 1);
  assert.equal(cacheStub.calls.length, 3);
  for (const call of cacheStub.calls) assert.equal(call.options.revalidate, 3600);
  assert.deepEqual(
    cacheStub.calls.map((call) => [...call.options.tags].join()).sort(),
    ['site-shell,categories', 'site-shell,header-scripts', 'site-shell,legal-pages'],
  );
});

test('site shell: a failing query keeps the old value', async () => {
  const { shell, cacheStub, db } = load();
  const { getSiteShell } = shell();
  const good = await getSiteShell();
  db.down = true;
  cacheStub.expire();
  assert.deepEqual(await getSiteShell(), good);
});

test('site shell: empty arrays only when nothing is cached and the query fails', async () => {
  const { shell, cacheStub, db } = load();
  const { getSiteShell } = shell();
  db.down = true;
  const empty = await getSiteShell();
  assert.deepEqual(JSON.parse(JSON.stringify(empty)), {
    categories: [], footerLegalPages: [], headerScripts: [],
  });
  // The fallback itself was not cached: the next call sees the recovered database.
  db.down = false;
  assert.equal((await getSiteShell()).categories.length, 2);
});

test('queries that feed cached pages throw instead of returning an empty result', async () => {
  const { db, queries, headerScripts } = load();
  db.down = true;
  for (const run of [
    () => queries.getCategories(),
    () => queries.getFeaturedOffers(6),
    () => queries.getFeaturedDeals(6),
    () => queries.getHomepageCounters(),
    () => headerScripts.getActiveHeaderScripts(),
  ]) {
    await assert.rejects(run, /ECONNREFUSED/);
  }
});

test('getCategories() and getCategories(type) share one SQL statement', async () => {
  const { db, queries } = load();
  const all = await queries.getCategories();
  const offers = await queries.getCategories('offers');
  assert.equal(all.length, 2);
  assert.deepEqual(offers.map((c) => c.id), [1]);
  const source = fs.readFileSync(path.join(root, 'lib/queries.ts'), 'utf8');
  assert.equal(source.match(/FROM categories c\s+WHERE c\.is_active = 1\s+ORDER BY/g).length, 1);
  // With React's real per-request cache the second call is served from the first one,
  // because both go through the same argument-less loader.
  assert.match(source, /const getActiveCategories = cache\(/);
});

test('homepage sections do not swallow a failed query', () => {
  for (const file of ['components/sections/FeaturedOffers.tsx', 'components/sections/FeaturedDeals.tsx']) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /catch\s*\(/, file);
  }
});
