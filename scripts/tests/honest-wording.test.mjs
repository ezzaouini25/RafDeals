// Public text claims only what is true, numbers are counted from rows, and links typed
// into item text are marked.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');

function publicSources(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return /(^|\/)(admin|api)$/.test(file) ? [] : publicSources(file);
    return /\.tsx?$/.test(entry.name) ? [file] : [];
  });
}

test('no public file makes a claim that cannot be proved', () => {
  const claims = /guaranteed (earnings|payouts)|scam-free|financial empowerment|genuine opportunity|maximize your returns|money-making|safety score|verified (customers|offers \(|guide|payouts)|manually (verified|tested)|\bclaim (offer|deal)\b|trusted (brands|platforms|businesses)|limited time only|top featured|exclusive (deals|promotions|discounts)/i;
  const found = [];
  for (const file of [...publicSources('app'), ...publicSources('components')]) {
    const match = read(file).match(claims);
    if (match) found.push(`${file}: ${match[0]}`);
  }
  assert.deepEqual(found, []);
});

test('brand spelling is RafDeals everywhere in public text', () => {
  for (const file of [...publicSources('app'), ...publicSources('components')]) {
    assert.doesNotMatch(read(file), /\bRAFDeals\b|\bRafdeals\b/, file);
  }
});

test('links that leave the site are marked; our own stay as typed', () => {
  const { prepareContent, hasSponsoredLinks } = loadTs('lib/content-html.ts');
  const out = prepareContent('<p><a class="x" href="https://shop.example/a?b=1&amp;c=2" rel="follow" target="_self" title="a > b">go</a></p>');
  assert.equal(out, '<p><a class="x" href="https://shop.example/a?b=1&amp;c=2" title="a > b" rel="sponsored nofollow noopener noreferrer" target="_blank">go</a></p>');
  assert.match(prepareContent("<a href='//other.example'>x</a>"), /rel="sponsored nofollow noopener noreferrer"/);
  assert.match(prepareContent('<a href="https://rafdeals.com.evil.example/">x</a>'), /sponsored/);

  for (const own of [
    '<a href="/offers">a</a>', '<a href="#terms">b</a>', '<a href="https://rafdeals.com/deals">c</a>',
    '<a href="https://www.rafdeals.com/">d</a>', '<a href="mailto:contact@rafdeals.com">e</a>', '<a name="top">f</a>',
  ]) {
    assert.equal(prepareContent(own), own);
    assert.equal(hasSponsoredLinks(own), false, own);
  }
  assert.equal(hasSponsoredLinks('<article><a href="http://other.example">x</a></article>'), true);
});

test('item and blog pages say we may earn when their text has outside links', () => {
  for (const file of ['app/offers/[slug]/page.tsx', 'app/deals/[slug]/page.tsx', 'app/blog/[slug]/page.tsx']) {
    assert.match(read(file), /hasSponsoredLinks\(\w+\) && <p [^>]*>\{AFFILIATE_TEXT_NOTICE\}/, file);
  }
});

test('a card says "Verified" only with a real check date, and "Ended" after the end', () => {
  const { cardCheck } = loadTs('lib/item-terms.ts');
  assert.deepEqual(cardCheck({}), { ended: false, month: null });
  assert.deepEqual(cardCheck({ created_at: '2026-01-01', updated_at: '2026-02-01' }), { ended: false, month: null });
  assert.deepEqual(cardCheck({ verified_date: '2026-03-01' }), { ended: false, month: 'Mar 2026' });
  assert.deepEqual(cardCheck({ verified_date: '2026-03-01', last_checked_at: '2026-05-31' }), { ended: false, month: 'May 2026' });
  assert.deepEqual(cardCheck({ verified_date: '2026-03-01', expires_at: '2000-01-01' }), { ended: true, month: null });
});

test('cards and item pages show no hand-typed score', () => {
  for (const file of ['components/ui/OfferCard.tsx', 'components/ui/DealCard.tsx', 'components/ui/FeaturedDealCard.tsx', 'app/offers/[slug]/page.tsx', 'app/deals/[slug]/page.tsx']) {
    assert.doesNotMatch(read(file), /\brating\b|Unverified|No rating/, file);
  }
});

test('homepage numbers are counted from approved and current rows', async () => {
  const seen = [];
  const queries = loadTs('lib/queries.ts', {
    react: { cache: (fn) => fn },
    './db': {
      __esModule: true,
      default: {
        execute: async (sql) => {
          seen.push(sql.replace(/\s+/g, ' '));
          return sql.includes('information_schema') ? [[]] : [[{ offers: '4', deals: 2, community: 0 }]];
        },
      },
    },
  });
  assert.deepEqual(await queries.getHomeStats(), { offers: 4, deals: 2, community: 0 });
  assert.match(seen.at(-1), /FROM comments_testimonials WHERE is_approved = 1 AND type IN \('review', 'testimonial'\)/);
  assert.doesNotMatch(seen.join(' '), /homepage_counters/);
  assert.doesNotMatch(read('components/sections/StatsSection.tsx'), /getHomepageCounters|suffix: '\+'/);
});

test('the three fixed testimonials always show, and only they carry their label', () => {
  const component = read('components/sections/Testimonials.tsx');
  assert.match(component, /\[\.\.\.realTestimonials\.slice\(0, MAX_APPROVED\), \.\.\.fallbackTestimonials\]/);
  assert.match(component, /\{fallbackTestimonials\.includes\(t\) && \(/);
});

test('the About page defines "Verified" once', () => {
  assert.match(read('lib/legal-pages.ts'), /we checked that the offer page and the stated terms were available on the date shown\. We do not guarantee the result\./);
  assert.match(read('app/legal/[slug]/page.tsx'), /slug === 'about-rafdeals'/);
});

test('links to authorities and reference sites are plain source links; shops stay paid; the notice needs a paid link', () => {
  const { prepareContent, hasSponsoredLinks, isReferenceHost } = loadTs('lib/content-html.ts');
  const rel = (href) => prepareContent(`<a href="${href}">x</a>`).match(/rel="([^"]*)"/)[1];
  for (const href of [
    'https://www.hhs.gov/hipaa/', 'https://tdi.texas.gov/tips/', 'https://www.sec.gov/x', 'https://www.harvard.edu/', 'https://www.gov.uk/guidance',
    'https://www.fca.org.uk/', 'https://register.fca.org.uk/', 'https://content.naic.org/x', 'https://commission.europa.eu/', 'https://www.reuters.com/a',
    'https://en.wikipedia.org/wiki/X', 'https://www.bbc.co.uk/news', 'https://www.consumerfinance.gov/',
  ]) {
    assert.equal(rel(href), 'nofollow noopener noreferrer', href);
    assert.match(prepareContent(`<a href="${href}">x</a>`), /target="_blank"/);
  }
  for (const href of [
    'https://www.rakuten.com/', 'https://www.homedepot.com/', 'https://fastestvpn.com/', 'https://www.slashgear.com/a', 'https://chatgpt.com/',
    // look-alikes are not references
    'https://fca.org.uk.evil.example/', 'https://notgov.com/', 'https://gov.example.com/', 'https://evilfca.org.uk/', 'https://wikipedia.org.example/', 'https://example.com/?u=https://www.gov.uk/',
  ]) {
    assert.equal(rel(href), 'sponsored nofollow noopener noreferrer', href);
  }
  assert.equal(isReferenceHost('WWW.GOV.UK.'), true);
  // the commission notice shows only for a paid link
  assert.equal(hasSponsoredLinks('<p><a href="https://www.fca.org.uk/">a</a> <a href="https://www.hhs.gov/">b</a> <a href="/offers">c</a></p>'), false);
  assert.equal(hasSponsoredLinks('<p><a href="https://www.fca.org.uk/">a</a> <a href="https://shop.example/">b</a></p>'), true);
  assert.equal(hasSponsoredLinks('<p>No links.</p>'), false);
});

test('the duplicate Rakuten deal address goes to the offer page with a permanent redirect', () => {
  const config = read('next.config.ts');
  assert.match(config, /source: '\/deals\/rakuten-100-cashback-bonus-2026-step-by-step-new-member-guide',\s*destination: '\/offers\/rakuten-100-cashback-bonus-2026-step-by-step-new-member-guide',\s*statusCode: 301/);
});
