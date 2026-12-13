// Run: node --test scripts/tests/logic-fixes.test.mjs
//
// The logic fixes of Phase 1B (T3). Pages and components are rendered or called with
// fakes: no database, no network, no browser.

import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const React = nodeRequire('react');
const { renderToStaticMarkup } = nodeRequire('react-dom/server');
const { NextRequest } = nodeRequire('next/server');
globalThis.React = React; // the test loader compiles JSX to React.createElement

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const nothing = () => null;
const Link = ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children);
const Image = ({ src, alt }) => React.createElement('img', { src, alt });
const component = { __esModule: true, default: nothing };
const icons = new Proxy({}, { get: () => nothing });
const ui = {
  'next/link': { __esModule: true, default: Link },
  'next/image': { __esModule: true, default: Image },
  'next/navigation': { useRouter: () => ({ push() {} }), usePathname: () => '/x', notFound: () => { throw new Error('404'); } },
  'lucide-react': icons,
};
const effectsOf = (source) => source.match(/useEffect\(\(\) => \{[\s\S]*?\n  \}, \[[^\]]*\]\);/g) ?? [];

function db(rows = []) {
  const queries = [];
  const pool = {
    execute: async (sql, params) => {
      if (/information_schema/.test(sql)) return [[]]; // the one-time question about new offer and deal columns: none here, and not counted
      queries.push({ sql: sql.replace(/\s+/g, ' '), params });
      if (pool.down) throw new Error('database is down');
      return [rows];
    },
  };
  return { pool, queries, module: { __esModule: true, default: pool } };
}
const loadQueries = (database) => loadTs('lib/queries.ts', { react: { cache: (fn) => fn }, './db': database.module });

// 1 ------------------------------------------------------------------------------
for (const [placement, sizes] of [['popup', ['popup']], ['sidebar', ['200x300', '240x400', '350x600']]]) {
  test(`1. sponsor route: placement=${placement} is used as a filter`, async () => {
    const database = db([{ id: 1, name: 'n', size: sizes[0] }]);
    const { GET } = loadTs('app/api/public/sponsor/route.ts', { '@/lib/db': database.module });
    await GET(new NextRequest(`http://x/api/public/sponsor?placement=${placement}`));
    const [{ sql, params }] = database.queries;
    assert.match(sql, /size IN \(\?/);
    assert.deepEqual(params, sizes);
  });
}

test('1. sponsor route: an unknown placement returns no sponsor and runs no query', async () => {
  const database = db([{ id: 1 }]);
  const { GET } = loadTs('app/api/public/sponsor/route.ts', { '@/lib/db': database.module });
  const response = await GET(new NextRequest('http://x/api/public/sponsor?placement=nowhere'));
  assert.deepEqual(await response.json(), { sponsor: null });
  assert.equal(database.queries.length, 0);
});

// 2 ------------------------------------------------------------------------------
test('2. newsletter: no block check on page load, only on focus or submit', () => {
  const source = read('components/ui/NewsletterSubscribe.tsx');
  for (const effect of effectsOf(source)) assert.doesNotMatch(effect, /checkSubscriptionBlock|checkBlock\(/);
  assert.equal(source.match(/checkSubscriptionBlock\(/g).length, 1);
  assert.match(source, /onFocus=\{\(\) => void checkBlock\(\)\}/);
  assert.match(source, /await checkBlock\(\)/);
});

// 3 ------------------------------------------------------------------------------
test('3. search: deals use the deal card, which links to /deals/<slug>', async () => {
  const Card = (name, base) => ({ __esModule: true, default: (props) => React.createElement('a', { href: `${base}/${(props.offer ?? props.deal ?? props.article).slug}` }, name) });
  const page = loadTs('app/search/page.tsx', {
    ...ui,
    '@/lib/queries': { searchContent: async () => ({ articles: [], offers: [{ id: 1, slug: 'an-offer' }], deals: [{ id: 2, slug: 'a-deal' }] }) },
    '@/components/ui/BlogCard': Card('blog', '/blog'),
    '@/components/ui/OfferCard': Card('offer', '/offers'),
    '@/components/ui/DealCard': Card('deal', '/deals'),
    // the search page reads its ad data itself and hands it to the ad slots
    '@/lib/ads': { getAds: async () => [], getSponsors: async () => [] },
    '@/components/ui/AdPlacement': { __esModule: true, default: nothing },
    '@/components/ui/GoogleAdSense': { __esModule: true, default: nothing },
  });
  const html = renderToStaticMarkup(await page.default({ searchParams: Promise.resolve({ q: 'x' }) }));
  assert.match(html, /href="\/deals\/a-deal"/);
  assert.doesNotMatch(html, /href="\/offers\/a-deal"/);
});

// 4 ------------------------------------------------------------------------------
for (const route of ['sponsor', 'advertisements']) {
  test(`4. /api/public/${route}: no revalidate export (it reads the query string)`, () => {
    const loaded = loadTs(`app/api/public/${route}/route.ts`, { '@/lib/db': db().module });
    assert.equal(loaded.revalidate, undefined);
  });
}

test('4. /api/public/advertisements keeps its cache header', async () => {
  const { GET } = loadTs('app/api/public/advertisements/route.ts', { '@/lib/db': db([{ id: 1, name: 'n' }]).module });
  const response = await GET(new NextRequest('http://x/api/public/advertisements?size=1x1'));
  assert.match(response.headers.get('cache-control'), /s-maxage=300/);
});

// 5 ------------------------------------------------------------------------------
test('5. the deals category page uses the deals sponsor placement, with sizes for it', () => {
  assert.match(read('app/deals/category/[categorySlug]/page.tsx'), /<SponsorAd placement="deals" \/>/);
  const { SPONSOR_SIZES } = loadTs('lib/ad-sizes.ts');
  assert.deepEqual(SPONSOR_SIZES.deals, SPONSOR_SIZES.offers);
});

for (const [section, all, noun] of [['offers', 'All Offers', 'offers'], ['deals', 'All Deals', 'deals'], ['blog', 'All Blog Posts', 'blog posts']]) {
  test(`5. filter bar on ${section} pages says "${noun}"`, () => {
    const Bar = loadTs('components/ui/CategoryFilterBar.tsx', ui).default;
    const html = renderToStaticMarkup(React.createElement(Bar, { section, categorySlug: 'c', categoryName: 'C', search: '', sort: 'newest', totalOffers: 7, paginatedCount: 3, sortOptions: [] }));
    assert.match(html, new RegExp(`href="/${section}"`));
    assert.ok(html.includes(all), html);
    assert.ok(html.replace(/<!-- -->/g, '').includes(`3 of 7 ${noun}`), html);
  });
}

for (const [view, section] of [['offers/category/[categorySlug]/OffersCategoryView', 'offers'], ['deals/category/[categorySlug]/DealsCategoryView', 'deals'], ['blog/category/[categorySlug]/BlogCategoryView', 'blog']]) {
  test(`5. ${section} category view tells the filter bar its section`, () => {
    assert.match(read(`app/${view}.tsx`), new RegExp(`<CategoryFilterBar[\\s\\S]{0,120}section="${section}"`));
  });
}

// 6 ------------------------------------------------------------------------------
test('6. the offers category page looks the category up with its type', async () => {
  const asked = [];
  const page = loadTs('app/offers/category/[categorySlug]/page.tsx', {
    ...ui,
    '@/lib/queries': {
      getCategoryBySlug: async (...args) => { asked.push(args); return { name: 'C' }; },
      getOffersByCategorySlug: async () => [],
      getCategories: async () => [],
    },
    './OffersCategoryView': component,
    '@/components/ui/ServerAds': { SponsorAd: nothing, DisplayAd: nothing },
  });
  await page.default({ params: Promise.resolve({ categorySlug: 'money' }) });
  assert.deepEqual(asked, [['money', 'offers']]);
});

// 7 ------------------------------------------------------------------------------
test('7. a failed comment query throws, so the old article page stays', async () => {
  const database = db();
  database.pool.down = true;
  await assert.rejects(() => loadQueries(database).getCommentsByArticleSlug('a'), /database is down/);
});

// 8 and 13 ----------------------------------------------------------------------
const CATEGORIES = [
  { id: 1, name: 'Both', slug: 'both', type: 'both', for_offers: 1, for_deals: 1, for_articles: 0, has_offers: 1, has_deals: 1, has_articles: 1 },
  { id: 2, name: 'Empty', slug: 'empty', type: 'offers', for_offers: 1, for_deals: 0, for_articles: 0, has_offers: 0, has_deals: 0, has_articles: 0 },
  { id: 3, name: 'Posts', slug: 'posts', type: 'offers', for_offers: 0, for_deals: 0, for_articles: 1, has_offers: 0, has_deals: 0, has_articles: 1 },
];

async function homepage() {
  const latest = [];
  const sections = Object.fromEntries(['Hero', 'FeaturedOffers', 'FeaturedDeals', 'HowItWorks', 'AboutUs', 'LatestBlog', 'StatsSection', 'Testimonials', 'FAQSection', 'CTABanner']
    .map((name) => [`@/components/sections/${name}`, component]));
  const listing = loadTs('lib/listing.ts');
  const page = loadTs('app/page.tsx', {
    ...sections,
    '@/components/ui/ServerAds': { SponsorAd: nothing, DisplayAd: nothing },
    '@/lib/listing': listing,
    '@/lib/queries': {
      getLatestArticles: async (limit) => { latest.push(limit); return Array.from({ length: limit }, (_, i) => ({ slug: `post-${i}`, title: `Post ${i}` })); },
      getFeaturedOffers: async () => [],
      getFeaturedDeals: async () => [],
      getCategories: async () => CATEGORIES,
      getApprovedTestimonials: async () => [],
    },
  });
  const tree = await page.default();
  const jsonLd = React.Children.toArray(tree.props.children)[0];
  const script = await jsonLd.type(jsonLd.props);
  return { latest, graph: JSON.parse(script.props.dangerouslySetInnerHTML.__html)['@graph'] };
}

test('8. the homepage asks for the latest articles with one limit, so one query runs', async () => {
  const { latest, graph } = await homepage();
  assert.equal(new Set(latest).size, 1, `limits asked: ${latest.join(', ')}`);
  assert.equal(graph.find((node) => node.name === 'Latest articles').numberOfItems, latest[0]);
});

test('13. section category lists hold only flagged categories with an active item', async () => {
  const database = db(CATEGORIES);
  const queries = loadQueries(database);
  const slugs = async (type) => (await queries.getCategories(type)).map((c) => c.slug);
  assert.deepEqual(await slugs('offers'), ['both']);
  assert.deepEqual(await slugs('deals'), ['both']);
  assert.deepEqual(await slugs('articles'), ['posts']);
  assert.equal((await queries.getCategories()).length, 3, 'the testimonial form still gets every category');
  assert.match(database.queries[0].sql, /EXISTS \(SELECT 1 FROM offers [^)]*is_active = 1\) AS has_offers/);
  assert.match(database.queries[0].sql, /AS has_deals/);
  assert.match(database.queries[0].sql, /AS has_articles/);
});

test('13. menus and footer use the same rule', () => {
  const layout = read('app/layout.tsx');
  for (const section of ['offers', 'articles', 'deals']) assert.ok(layout.includes(`linkableCategories(allCategories, '${section}')`), section);
});

const BlogCard = () => loadTs('components/ui/BlogCard.tsx', ui).default;
const article = (for_articles) => ({ id: 1, slug: 'a', title: 'Title', description: 'd', created_at: '2026-01-01', views: 0, category: { name: 'Cat', slug: 'cat', for_articles } });

test('13. a blog card links its category only when that category is for articles', () => {
  const render = (flag) => renderToStaticMarkup(React.createElement(BlogCard(), { article: article(flag) }));
  assert.match(render(1), /href="\/blog\/category\/cat"/);
  assert.doesNotMatch(render(0), /\/blog\/category\//);
  assert.match(render(0), /Cat/);
  const { toArticleCard } = loadTs('lib/listing.ts');
  assert.equal(toArticleCard({ ...article(0), category_slug: 'cat' }).category.slug, null);
  assert.equal(toArticleCard({ ...article(0), category_slug: 'cat' }).category_slug, null);
});

for (const [section, flag] of [['offers', 'offers'], ['deals', 'deals'], ['blog', 'articles']]) {
  test(`13. ${section} item page and breadcrumb link the category only when it is for ${flag}`, () => {
    for (const file of [`app/${section}/[slug]/page.tsx`, `app/${section}/[slug]/layout.tsx`]) {
      assert.match(read(file), new RegExp(`const categorySlug = categoryLinkSlug\\([^;]*, '${flag}'\\)`), file);
      assert.doesNotMatch(read(file), /category\/\$\{categorySlug \|\| ''\}/, file);
    }
  });
}

// 9 ------------------------------------------------------------------------------
test('9. testimonial form: no endless "Loading…" without categories', () => {
  const source = read('components/sections/TestimonialForm.tsx');
  assert.doesNotMatch(source, /categories\.length === 0 \? 'Loading/);
  assert.match(source, /categories\.length === 0 \? 'No payout types available'/);
});

// 10 -----------------------------------------------------------------------------
async function headerScripts(placement, raw_code) {
  const HeaderScripts = loadTs('components/HeaderScripts.tsx', {
    '@/lib/site-shell': { getSiteShell: async () => ({ headerScripts: [{ id: 1, placement, raw_code }] }) },
  }).default;
  return renderToStaticMarkup(await HeaderScripts({ placement }));
}

const SNIPPET = '<!-- tag --><meta name="verify" content="abc">\n<script async src="https://example.invalid/a.js" crossorigin="anonymous"></script>\n<script>window.q = window.q || []; if (1 < 2) q.push("x");</script>\n<style>body > p { color: red }</style>';

// Since Phase 4 a script waits for consent (consent.test.mjs); the other head tags are written as before.
test('10. head tags are written with no <div> around them, in the same order', async () => {
  const html = await headerScripts('head_close', SNIPPET);
  assert.doesNotMatch(html, /<div|<script/);
  const order = ['name="verify"', 'body > p'].map((part) => html.indexOf(part));
  assert.ok(order.every((at) => at >= 0) && order[0] < order[1], html);
});

// 11 -----------------------------------------------------------------------------
test('11. server actions accept 4 MB', () => {
  const config = loadTs('next.config.ts', { '@next/bundle-analyzer': { __esModule: true, default: () => (value) => value } }).default;
  assert.equal(config.experimental?.serverActions?.bodySizeLimit, '4mb');
});

test('11. testimonial form explains a photo that is too large', () => {
  const source = read('components/sections/TestimonialForm.tsx');
  assert.match(source, /file\.size > MAX_PHOTO_BYTES/);
  assert.match(source, /photo is too large/i);
});

// 12 -----------------------------------------------------------------------------
test('12. a blog card has no link inside a link', () => {
  const html = renderToStaticMarkup(React.createElement(BlogCard(), { article: article(1) }));
  let depth = 0;
  for (const tag of html.match(/<\/?a[\s>]/g)) {
    depth += tag.startsWith('</') ? -1 : 1;
    assert.ok(depth <= 1, 'nested <a>');
  }
  assert.match(html, /href="\/blog\/a"/);
});

test('12. the comment form renders the same on the server and in the browser', () => {
  const Comments = loadTs('app/blog/[slug]/CommentsSection.tsx', {
    ...ui,
    '@/app/actions/comment': {},
    '@/lib/fingerprint': {},
  }).default;
  const random = Math.random;
  try {
    const render = (value) => { Math.random = () => value; return renderToStaticMarkup(React.createElement(Comments, { articleSlug: 'a', initialComments: [] })); };
    assert.equal(render(0.1), render(0.9));
  } finally {
    Math.random = random;
  }
});

test('a deals-only category resolves, with its canonical under /deals/category/', async () => {
  // answers like the table would for a category that is for deals and not for offers
  const database = db();
  database.pool.execute = async (sql) => [/for_deals = 1/.test(sql) ? [{ name: 'Cashback', slug: 'cashback' }] : []];
  const layout = loadTs('app/deals/category/[categorySlug]/layout.tsx', {
    ...ui,
    '@/lib/queries': loadQueries(database),
  });
  const props = { children: 'page', params: Promise.resolve({ categorySlug: 'cashback' }) };

  const metadata = await layout.generateMetadata(props);
  assert.notEqual(metadata.title, 'Category Not Found');
  assert.equal(metadata.alternates.canonical, 'https://rafdeals.com/deals/category/cashback');
  assert.equal(metadata.openGraph.url, 'https://rafdeals.com/deals/category/cashback');
  await assert.doesNotReject(() => layout.default(props), 'the page must not answer "not found"');
});
