// `next build` must finish without a database: every generateStaticParams returns []
// when its query fails, and each route defines it only once.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

const ROUTES = [
  'app/offers/[slug]',
  'app/deals/[slug]',
  'app/blog/[slug]',
  'app/offers/category/[categorySlug]',
  'app/deals/category/[categorySlug]',
  'app/blog/category/[categorySlug]',
  'app/legal/[slug]',
];

// Stands in for any import that the function under test never calls.
const anything = () => new Proxy(function stub() {}, {
  get: (_target, key) => (key === '__esModule' ? true : anything()),
  apply: () => anything(),
});

const failingQueries = new Proxy({}, {
  get: (_target, key) => (key === '__esModule'
    ? true
    : async () => { throw new Error('connect ECONNREFUSED'); }),
});

function loadPage(file) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const fakes = {};
  for (const [, name] of source.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)) fakes[name] = anything();
  fakes['@/lib/queries'] = failingQueries;
  return loadTs(file, fakes);
}

for (const route of ROUTES) {
  test(`${route}: generateStaticParams returns [] when the query fails`, async () => {
    const { generateStaticParams } = loadPage(`${route}/page.tsx`);
    assert.deepEqual(await generateStaticParams(), []);
  });

  test(`${route}: only page.tsx defines generateStaticParams`, () => {
    const layout = path.join(root, route, 'layout.tsx');
    if (!fs.existsSync(layout)) return;
    assert.doesNotMatch(fs.readFileSync(layout, 'utf8'), /generateStaticParams/);
  });
}

// ------------------------------------------------------------------
// Queries used by pages that are prerendered at build time
// ------------------------------------------------------------------
function loadQueries() {
  const db = { execute: async () => { throw new Error('connect ECONNREFUSED'); } };
  return loadTs('lib/queries.ts', { react: { cache: (fn) => fn }, './db': { __esModule: true, default: db } });
}

const BUILD_QUERIES = [
  ['getCategories', ['offers'], []],
  ['getFeaturedOffers', [6], []],
  ['getFeaturedDeals', [6], []],
  ['getLatestArticles', [6], []],
  ['getAllOffers', [], []],
  ['getAllDeals', [], []],
  ['getAllArticles', [], []],
  ['getAllLegalPageSlugs', [], []],
  ['getHomepageCounters', [], null],
];

async function withPhase(phase, run) {
  const before = process.env.NEXT_PHASE;
  if (phase) process.env.NEXT_PHASE = phase;
  else delete process.env.NEXT_PHASE;
  const warn = console.warn;
  console.warn = () => {};
  try {
    await run();
  } finally {
    console.warn = warn;
    if (before === undefined) delete process.env.NEXT_PHASE;
    else process.env.NEXT_PHASE = before;
  }
}

test('during next build, page queries give an empty result instead of failing the build', async () => {
  const queries = loadQueries();
  await withPhase('phase-production-build', async () => {
    for (const [name, args, empty] of BUILD_QUERIES) {
      assert.deepEqual(await queries[name](...args), empty, name);
    }
  });
});

test('at run time the same queries throw, so the last good page stays', async () => {
  const queries = loadQueries();
  await withPhase(undefined, async () => {
    for (const [name, args] of BUILD_QUERIES) {
      await assert.rejects(() => queries[name](...args), /ECONNREFUSED/, name);
    }
  });
});

test('the loaders behind the site shell throw even during a build, so no empty value is cached', async () => {
  const queries = loadQueries();
  await withPhase('phase-production-build', async () => {
    await assert.rejects(() => queries.getActiveCategories(), /ECONNREFUSED/);
    await assert.rejects(() => queries.getFooterLegalPages(), /ECONNREFUSED/);
  });
});
