// Run: node --test scripts/tests/seo-pages.test.mjs
//
// Titles, descriptions, canonicals, robots rules and redirects. The database is a fake.

import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const React = nodeRequire('react');
const { renderToStaticMarkup } = nodeRequire('react-dom/server');
globalThis.React = React;

const none = { __esModule: true, default: () => null };
const fakes = {
  'next/font/google': { Inter: () => ({}) },
  './globals.css': {},
  '@/lib/db': { __esModule: true, default: { execute: async () => [[]] } },
  './db': { __esModule: true, default: { execute: async () => [[]] } },
  react: { ...React, cache: (fn) => fn },
  'next/cache': { unstable_cache: (fn) => fn },
  'server-only': {},
  '@/components/ui/ServerAds': { SponsorAd: () => null, DisplayAd: () => null },
};

const STATIC_PAGES = {
  '': 'app/page.tsx',
  '/offers': 'app/offers/page.tsx',
  '/deals': 'app/deals/page.tsx',
  '/blog': 'app/blog/page.tsx',
  '/guide': 'app/guide/page.tsx',
  '/legal': 'app/legal/page.tsx',
  '/contact': 'app/contact/layout.tsx',
};

// The list pages import their client views; those are not needed for the metadata
const views = { './OffersList': none, './DealsList': none, './BlogListing': none };
const homeSections = Object.fromEntries(
  ['Hero', 'FeaturedOffers', 'FeaturedDeals', 'HowItWorks', 'AboutUs', 'LatestBlog', 'StatsSection', 'Testimonials', 'FAQSection', 'CTABanner']
    .map((name) => [`@/components/sections/${name}`, none]),
);

const metadataOf = (file) => loadTs(file, { ...fakes, ...views, ...homeSections }).metadata;

test('each fixed page has its own title, description and canonical on the apex domain', () => {
  const titles = new Set();
  const descriptions = new Set();
  for (const [address, file] of Object.entries(STATIC_PAGES)) {
    const metadata = metadataOf(file);
    const title = metadata.title.absolute;
    assert.ok(title.endsWith(' | RafDeals') && title.split('RafDeals |').length === 1, title);
    assert.ok(title.length >= 45 && title.length <= 62, `${address || '/'} title is ${title.length} characters`);
    assert.ok(metadata.description.length >= 120 && metadata.description.length <= 156, `${address || '/'} description is ${metadata.description.length}`);
    assert.equal(metadata.alternates.canonical, `https://rafdeals.com${address}`);
    assert.equal(metadata.openGraph.url, metadata.alternates.canonical);
    assert.match(metadata.openGraph.images[0].url, /\/img\/og-default\.jpg$/);
    assert.match(metadata.twitter.images[0], /\/img\/og-default\.jpg$/);
    titles.add(title);
    descriptions.add(metadata.description);
  }
  assert.equal(titles.size, Object.keys(STATIC_PAGES).length);
  assert.equal(descriptions.size, Object.keys(STATIC_PAGES).length);
});

test('search and the 404 page are not for the index', () => {
  const search = loadTs('app/search/layout.tsx').metadata;
  assert.equal(search.robots.index, false);
  const missing = loadTs('app/not-found.tsx').metadata;
  assert.equal(missing.robots.index, false);
});

test('a stored title keeps one brand, and a long description is cut between words', () => {
  const { pageMetadata, summary } = loadTs('lib/seo.ts');
  for (const typed of ['Great offer | RafDeals', 'Great offer - Rafdeals.com', 'Great offer']) {
    assert.equal(pageMetadata({ title: typed, description: 'd', path: '/x' }).title.absolute, 'Great offer | RafDeals');
  }
  const cut = summary(`<p>${'word '.repeat(60)}</p>`);
  assert.ok(cut.length <= 156 && cut.endsWith('word…'), cut);
  assert.equal(summary('<b>Tom &amp; Jerry</b> [offer:x]'), 'Tom & Jerry');
});

test('robots.txt keeps the admin and search out and lists the sitemap', () => {
  const robots = loadTs('app/robots.ts').default();
  assert.deepEqual(robots.rules, [{ userAgent: '*', allow: '/', disallow: ['/admin', '/api/admin', '/search'] }]);
  assert.equal(robots.sitemap, 'https://rafdeals.com/sitemap.xml');
});

test('/about, the removed Guides category and the duplicate Rakuten deal redirect with 301, and admin and API are noindex', async () => {
  const config = loadTs('next.config.ts', { '@next/bundle-analyzer': { __esModule: true, default: () => (c) => c } }).default;
  const redirects = await config.redirects();
  assert.deepEqual(redirects.map((r) => [r.source, r.destination, r.statusCode]), [
    ['/about', '/legal/about-rafdeals', 301],
    ['/blog/category/guides', '/blog', 301],
    ['/deals/rakuten-100-cashback-bonus-2026-step-by-step-new-member-guide', '/offers/rakuten-100-cashback-bonus-2026-step-by-step-new-member-guide', 301],
  ]);
  const headers = await config.headers();
  for (const source of ['/admin/:path*', '/api/:path*']) {
    assert.deepEqual(headers.find((h) => h.source === source)?.headers, [{ key: 'X-Robots-Tag', value: 'noindex' }], source);
  }
});

test('the removed Guides category is not linked', () => {
  const { categoryLinkSlug, linkableCategories } = loadTs('lib/listing.ts');
  const guides = { slug: 'guides', for_articles: 1, has_articles: 1, for_offers: 1, has_offers: 1 };
  assert.equal(categoryLinkSlug(guides, 'articles'), null);
  assert.deepEqual(linkableCategories([guides], 'articles'), []);
  assert.deepEqual(linkableCategories([guides], 'offers'), [guides]);
});

test('/legal links the six legal pages and has one h1', () => {
  const Page = loadTs('app/legal/page.tsx').default;
  const html = renderToStaticMarkup(React.createElement(Page));
  assert.deepEqual([...html.matchAll(/href="\/legal\/([a-z-]+)"/g)].map((m) => m[1]), [
    'about-rafdeals', 'affiliate-disclosure', 'privacy-policy', 'cookie-policy', 'terms-of-service', 'financial-disclaimer',
  ]);
  assert.equal(html.match(/<h1/g).length, 1);
});
