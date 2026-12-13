// Run: node --test scripts/tests/visitor-design.test.mjs
//
// The visitor side of Phase 5B: the shared card, the item summary box, the list filters, the
// order of the item page, and the blog card.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const React = nodeRequire('react');
const { renderToStaticMarkup } = nodeRequire('react-dom/server');
globalThis.React = React;
const h = React.createElement;
const html = (element) => renderToStaticMarkup(element);
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const fakes = {
  'next/link': { __esModule: true, default: ({ href, children, ...rest }) => h('a', { href, ...rest }, children) },
  'next/image': { __esModule: true, default: ({ alt, src }) => h('img', { alt, src: typeof src === 'string' ? src : '' }) },
  '@/components/ui/SiteImage': { __esModule: true, default: ({ alt, src }) => h('img', { alt, src: typeof src === 'string' ? src : '' }) },
};
const card = loadTs('components/ui/ItemCard.tsx', fakes).default;
const summary = loadTs('components/ui/ItemSummary.tsx', fakes).default;
const blog = loadTs('components/ui/BlogCard.tsx', fakes).default;
const filter = loadTs('lib/reward-filter.ts', fakes);

const OLD = { id: 1, slug: 'old-one', title: 'Old offer', content: 'Some text', category_name: 'Banking', payout_amount: '$150', pay_name: 'Bonus', country: 'US', is_boosted: 0 };
const NEW = {
  ...OLD, slug: 'new-one', title: 'New offer',
  reward_type: 'signup_bonus', reward_amount: '300', reward_unit: 'USD', main_condition: 'after $500 spending within 90 days',
  payment_methods: 'paypal,bank_transfer', audience: 'new_customers', eligible_regions: 'GLOBAL',
};

test('a card with structured fields shows the headline, chips and one button', () => {
  const out = html(h(card, { item: NEW, section: 'offers' }));
  assert.match(out, /Signup bonus: \$300 after \$500 spending within 90 days/);
  assert.match(out, /<ul[^>]*aria-label="Details"/);
  assert.equal((out.match(/<a /g) || []).length, 1, 'one link per card');
  assert.match(out, /min-h-11/);
  assert.match(out, /View details/);
});

test('a card with only the old fields shows the old text with its old label', () => {
  const out = html(h(card, { item: OLD, section: 'offers' }));
  assert.match(out, />Bonus</);
  assert.match(out, /\$150/);
  assert.doesNotMatch(out, /Reward</);
});

test('a card with no reward at all says "Check Details" with the section label', () => {
  const none = { ...OLD, payout_amount: null, pay_name: null };
  assert.match(html(h(card, { item: none, section: 'offers' })), /Payout[\s\S]*Check Details/);
  assert.match(html(h(card, { item: none, section: 'deals' })), /Offer Value[\s\S]*Check Details/);
});

test('"Verified" needs a real check date, and "Ends" needs an end date', () => {
  assert.doesNotMatch(html(h(card, { item: OLD, section: 'offers' })), /Verified|Ends /);
  const dated = { ...OLD, last_checked_at: '2099-01-01T00:00:00Z', expires_at: '2099-02-03T00:00:00Z' };
  const out = html(h(card, { item: dated, section: 'offers' }));
  assert.match(out, /Verified/);
  assert.match(out, /Ends /);
});

test('the preview card has no link', () => {
  assert.doesNotMatch(html(h(card, { item: NEW, section: 'offers', preview: true })), /<a[ >]/);
});

test('the item summary leaves out every row without a value', () => {
  const empty = html(h(summary, { rewardLabel: 'Payout', children: h('button', null, 'Go') }));
  assert.doesNotMatch(empty, /<dt/);
  const full = html(h(summary, {
    merchant: 'Acme', rewardLabel: 'Reward', reward: 'Signup bonus: $300', condition: 'Spend $500',
    facts: [{ label: 'Where', value: 'Worldwide' }], children: h('button', null, 'Go'),
  }));
  for (const word of ['Merchant', 'Reward', 'Main condition', 'Where', 'Worldwide']) assert.match(full, new RegExp(word));
  assert.doesNotMatch(full, /Promo code/);
});

test('the promo code shows in the summary only when there is one', () => {
  const withCode = html(h(summary, { rewardLabel: 'Reward', promoCode: 'SAVE20', children: null }));
  assert.match(withCode, /Promo code/);
  assert.match(withCode, /SAVE20/);
  assert.match(withCode, /Copy code/);
  // offers never get one: the page passes no promoCode, and the column does not exist for them
  assert.doesNotMatch(read('app/offers/[slug]/page.tsx'), /promoCode/);
  assert.match(read('app/deals/[slug]/page.tsx'), /promoCode=\{deal\.promo_code\}/);
});

test('the filters only offer words that some item has, and nothing is lost when none match', () => {
  const options = filter.rewardFilterOptions([NEW, OLD]);
  assert.deepEqual(options.types.map((o) => o.value), ['signup_bonus']);
  assert.deepEqual(options.payments.map((o) => o.value).sort(), ['bank_transfer', 'paypal']);
  assert.deepEqual(filter.rewardFilterOptions([OLD]), { types: [], payments: [], audiences: [] });
  assert.equal(filter.matchesRewardFilters(OLD, filter.NO_REWARD_FILTERS), true);
  assert.equal(filter.matchesRewardFilters(OLD, { ...filter.NO_REWARD_FILTERS, type: 'signup_bonus' }), false);
  assert.equal(filter.matchesRewardFilters(NEW, { ...filter.NO_REWARD_FILTERS, payment: 'paypal' }), true);
  assert.equal(filter.matchesRewardFilters(NEW, { ...filter.NO_REWARD_FILTERS, payment: 'crypto' }), false);
});

test('the audience "everyone" fits both new and existing customers', () => {
  const everyone = { audience: 'everyone' };
  assert.equal(filter.matchesRewardFilters(everyone, { ...filter.NO_REWARD_FILTERS, audience: 'new_customers' }), true);
  assert.equal(filter.matchesRewardFilters({ audience: 'new_customers' }, { ...filter.NO_REWARD_FILTERS, audience: 'existing_customers' }), false);
  assert.equal(filter.rewardFilterOptions([everyone]).audiences.length, 0);
});

test('the lists still render on the server with a revalidate time', () => {
  for (const file of ['app/offers/page.tsx', 'app/deals/page.tsx']) {
    assert.match(read(file), /export const revalidate = 60/);
    assert.doesNotMatch(read(file), /searchParams|cookies\(|headers\(/);
  }
});

test('on the item pages the terms come after the description and before the similar items', () => {
  for (const file of ['app/offers/[slug]/page.tsx', 'app/deals/[slug]/page.tsx']) {
    const src = read(file);
    const at = (needle) => src.indexOf(needle);
    assert.ok(at('<ItemSummary') > 0 && at('<ItemSummary') < at('article-body-custom'), `${file} summary first`);
    assert.ok(at('article-body-custom') < at('<TermsChecked'), `${file} terms after the description`);
    assert.ok(at('<TermsChecked') < at('id="related"') || at('<TermsChecked') < at('<section className="bg-white section-y'), `${file} terms before similar`);
    assert.equal((src.match(/<TermsChecked/g) || []).length, 1);
  }
});

test('the affiliate notice stays above the button', () => {
  for (const file of ['components/ui/OfferClickTracker.tsx', 'components/ui/DealClickTracker.tsx']) {
    const src = read(file);
    const notice = src.indexOf("{AFFILIATE_NOTICE}");
    const button = src.indexOf("rel={AFFILIATE_REL}");
    assert.ok(notice >= 0 && button >= 0 && notice < button, file);
  }
});

test('the blog card has one link for the card, a 44 px button and no tiny text', () => {
  const article = { id: 1, slug: 'post', title: 'A post', description: 'About it', created_at: '2026-01-02', views: 1200, read_time: 4, category_name: 'Guides', category_slug: 'guides' };
  const out = html(h(blog, { article }));
  assert.equal((out.match(/<a /g) || []).length, 2, 'title link and category link');
  assert.match(out, /min-h-11/);
  assert.match(out, /1\.2k/);
  assert.doesNotMatch(read('components/ui/BlogCard.tsx'), /text-\[(9|10|11)px\]/);
});

test('the shared type and spacing scale exists and the section headings use it', () => {
  const css = read('app/globals.css');
  for (const name of ['page-title', 'section-title', 'section-y']) assert.match(css, new RegExp(`@utility ${name}`));
  for (const file of ['FeaturedOffers', 'FeaturedDeals', 'LatestBlog', 'HowItWorks', 'FAQSection']) {
    assert.match(read(`components/sections/${file}.tsx`), /section-title/, file);
    assert.match(read(`components/sections/${file}.tsx`), /section-y/, file);
  }
});

test('the lists say whether nothing is listed or the filters hide it', () => {
  for (const file of ['app/offers/OffersList.tsx', 'app/deals/DealsList.tsx']) {
    const src = read(file);
    assert.match(src, /are listed right now/);
    assert.match(src, /match these filters/);
  }
});

test('the search results use the shared cards, so the headline line shows there too', () => {
  const page = read('app/search/page.tsx');
  assert.match(page, /import OfferCard/);
  assert.match(page, /import DealCard/);
  assert.match(read('lib/queries.ts'), /cardColumns/);
  // the popup lists popular search words only, so it has no result row to put a headline on
  assert.doesNotMatch(read('components/ui/SearchPopup.tsx'), /payout_amount|reward_type/);
});
