// Run: node --test scripts/tests/structured-data.test.mjs
//
// Every structured data block of the representative pages, built on fake data: valid JSON,
// no ratings, no search box, no product claims, and only the confirmed email address.

import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const React = nodeRequire('react');
const { renderToStaticMarkup } = nodeRequire('react-dom/server');
globalThis.React = React;

const item = (kind) => ({
  id: 1,
  slug: `a-${kind}`,
  title: `A ${kind} </script>`,
  content: '<p>Text</p>',
  rating: 4.8, // the admin score must not become a rating for search engines
  brand_name: 'Brand',
  // The structured reward fields of Phase 5B: they are shown on the page, never in the JSON-LD
  reward_type: 'signup_bonus',
  reward_amount: '300.00',
  reward_unit: 'USD',
  main_condition: 'after $500 spending within 90 days',
  audience: 'new_customers',
  eligible_regions: 'US,CA',
  payment_methods: 'paypal,bank_transfer',
  reward_delivery: 'cash',
  promo_code: 'SAVE20',
  payout_amount: '$300',
  offer_link: 'https://merchant.invalid',
  created_at: '2026-10-01 10:00:00', // as stored: no "T" and no zone
  updated_at: new Date('2026-11-01T10:00:00.000Z'),
  category: { name: 'Cashback', slug: 'cashback', for_offers: 1, for_deals: 1, for_articles: 1 },
});
const legal = { slug: 'privacy-policy', title: 'Privacy Policy', content: '<p>x</p>', updated_at: '2026-11-01' };

const queries = {
  getFeaturedOffers: async () => [item('offer')],
  getFeaturedDeals: async () => [item('deal')],
  getLatestArticles: async () => [item('article')],
  getApprovedTestimonials: async () => [],
  getCategories: async () => [],
  getAllOffers: async () => [item('offer')],
  getAllDeals: async () => [item('deal')],
  getAllArticles: async () => [item('article')],
  getOfferBySlug: async () => item('offer'),
  getDealBySlug: async () => item('deal'),
  getArticleBySlug: async () => item('article'),
  getLegalPageBySlug: async () => legal,
};

const none = { __esModule: true, default: () => null };
const fakes = {
  '@/lib/queries': queries,
  '@/components/ui/ServerAds': { SponsorAd: () => null, DisplayAd: () => null },
  './OffersList': none,
  './DealsList': none,
  './BlogListing': none,
  ...Object.fromEntries(
    ['Hero', 'FeaturedOffers', 'FeaturedDeals', 'HowItWorks', 'AboutUs', 'LatestBlog', 'StatsSection', 'Testimonials', 'FAQSection', 'CTABanner']
      .map((name) => [`@/components/sections/${name}`, none]),
  ),
};

const params = (values) => ({ children: null, params: Promise.resolve(values) });
const PAGES = {
  home: ['app/page.tsx'],
  offers: ['app/offers/page.tsx'],
  deals: ['app/deals/page.tsx'],
  blog: ['app/blog/page.tsx'],
  offer: ['app/offers/[slug]/layout.tsx', params({ slug: 'a-offer' })],
  deal: ['app/deals/[slug]/layout.tsx', params({ slug: 'a-deal' })],
  article: ['app/blog/[slug]/layout.tsx', params({ slug: 'a-article' })],
  legal: ['app/legal/[slug]/layout.tsx', params({ slug: 'privacy-policy' })],
  legalIndex: ['app/legal/page.tsx'],
  contact: ['app/contact/layout.tsx', { children: null }],
};

async function blocksOf([file, props = {}]) {
  const Component = loadTs(file, fakes).default;
  const html = renderToStaticMarkup(await Component(props));
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => ({ text: m[1], data: JSON.parse(m[1]) }));
}

const nodes = (blocks) => blocks.flatMap((b) => b.data['@graph'] ?? [b.data]);

for (const [name, page] of Object.entries(PAGES)) {
  test(`${name}: one block of valid JSON with nothing that is not on the page`, async () => {
    const blocks = await blocksOf(page);
    assert.equal(blocks.length, 1);
    for (const { text } of blocks) {
      assert.doesNotMatch(text, /AggregateRating|SearchAction|potentialAction|ratingValue|reviewCount|ratingCount|"Review"|"Product"|"Offer"|priceCurrency|availability":|InStock|sameAs/);
      for (const email of text.match(/[\w.+-]+@[\w-]+\.[a-z]{2,}/gi) ?? []) assert.equal(email, 'contact@rafdeals.com');
      assert.doesNotMatch(text, /</, 'stored text must not be able to close the tag');
    }
  });
}

test('the home page names the organisation with its confirmed address and a real logo', async () => {
  const organization = nodes(await blocksOf(PAGES.home)).find((n) => n['@type'] === 'Organization');
  assert.equal(organization.name, 'RafDeals');
  assert.equal(organization.url, 'https://rafdeals.com');
  assert.equal(organization.contactPoint.email, 'contact@rafdeals.com');
  assert.equal(organization.logo.url, 'https://rafdeals.com/img/logo.png');
});

test('an item page is a WebPage with breadcrumbs; an article also an Article', async () => {
  assert.deepEqual(nodes(await blocksOf(PAGES.offer)).map((n) => n['@type']), ['WebPage', 'BreadcrumbList']);
  assert.deepEqual(nodes(await blocksOf(PAGES.deal)).map((n) => n['@type']), ['WebPage', 'BreadcrumbList']);
  assert.deepEqual(nodes(await blocksOf(PAGES.article)).map((n) => n['@type']), ['WebPage', 'BreadcrumbList', 'Article']);
});

test('every date is ISO 8601 with a time zone', async () => {
  const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(Z|[+-]\d\d:\d\d)$/;
  let seen = 0;
  for (const page of Object.values(PAGES)) {
    for (const node of nodes(await blocksOf(page))) {
      for (const key of ['datePublished', 'dateModified']) {
        if (node[key] === undefined) continue;
        assert.match(node[key], ISO, `${node['@type']} ${key}`);
        seen += 1;
      }
    }
  }
  assert.ok(seen >= 8, 'offer, deal, article page and Article block all state their dates');
  const [page] = nodes(await blocksOf(PAGES.offer));
  assert.equal(page.datePublished, '2026-10-01T10:00:00+00:00');
  assert.equal(page.dateModified, '2026-11-01T10:00:00+00:00');
  const { isoDate } = loadTs('lib/structured-data.ts');
  assert.equal(isoDate('2026-11-20'), '2026-11-20T00:00:00+00:00');
  assert.equal(isoDate('2026-11-20T10:00:00+02:00'), '2026-11-20T08:00:00+00:00');
  assert.equal(isoDate('not a date'), undefined);
  assert.equal(isoDate(null), undefined);
});

test('a list page lists only what it shows, and nothing when it is empty', async () => {
  const [page] = nodes(await blocksOf(PAGES.offers));
  assert.deepEqual(page.mainEntity.itemListElement.map((e) => e.url), ['https://rafdeals.com/offers/a-offer']);
  fakes['@/lib/queries'] = { ...queries, getAllOffers: async () => [] };
  try {
    assert.equal(nodes(await blocksOf(PAGES.offers))[0].mainEntity, undefined);
  } finally {
    fakes['@/lib/queries'] = queries;
  }
});

test('an h1 typed into stored text is written as an h2', () => {
  const { prepareContent } = loadTs('lib/content-html.ts');
  assert.equal(prepareContent('<H1 class="x">A</H1><h1>B</h1>'), '<h2 class="x">A</h2><h2>B</h2>');
  for (const file of ['app/offers/[slug]/page.tsx', 'app/deals/[slug]/page.tsx', 'app/blog/[slug]/page.tsx']) {
    assert.match(nodeRequire('node:fs').readFileSync(path.join(root, file), 'utf8'), /prepareContent\(/, file);
  }
});

test('the new reward, payment and promo fields never reach the structured data', async () => {
  const ALLOWED = new Set(['WebPage', 'CollectionPage', 'BreadcrumbList', 'ItemList', 'Article', 'Organization', 'WebSite', 'ListItem', 'ImageObject', 'ContactPoint', 'Person', 'ContactPage']);
  // Types and properties of rich results that this site does not claim, and the values of the new fields
  const FORBIDDEN = /"@type":"(Product|Offer|AggregateOffer|AggregateRating|Review|Rating)"|"(offers|aggregateRating|review|price|priceCurrency|availability)":|SAVE20|signup_bonus|Signup bonus|bank_transfer|new_customers|500 spending/;
  for (const [name, page] of Object.entries(PAGES)) {
    const blocks = await blocksOf(page);
    for (const { text, data } of blocks) {
      assert.doesNotMatch(text, FORBIDDEN, name);
      for (const node of data['@graph'] ?? [data]) {
        const types = [].concat(node['@type']);
        for (const type of types) assert.ok(ALLOWED.has(type), `${name}: ${type} is not an allowed type`);
      }
    }
  }
});
