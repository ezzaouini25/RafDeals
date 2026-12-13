// Every merchant button says that we may earn money, and tells search engines the link is paid.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';

const require = createRequire(path.join(root, 'package.json'));
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
global.React = React;

const NOTICE = 'We may earn a commission if you use this link. It costs you nothing extra.';
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

for (const [name, prop] of [['OfferClickTracker', 'offerLink'], ['DealClickTracker', 'dealLink']]) {
  test(`${name}: notice directly above the link, paid-link rel`, () => {
    const Tracker = loadTs(`components/ui/${name}.tsx`, { react: React }).default;
    const html = renderToStaticMarkup(React.createElement(Tracker, { [prop]: 'https://example.invalid/go', slug: 'a', id: 1 }, 'Visit'));
    assert.ok(html.includes(`${NOTICE}</p><a `), html);
    assert.match(html, /rel="sponsored nofollow noopener"/);
  });
}

test('the sentence is written in one place only', () => {
  for (const file of ['components/ui/OfferClickTracker.tsx', 'components/ui/DealClickTracker.tsx']) {
    assert.doesNotMatch(read(file), /may earn a commission/);
  }
  assert.equal(read('lib/affiliate.ts').includes(NOTICE), true);
});

test('offer and deal pages open with a summary that holds the main button', () => {
  for (const [file, tracker] of [['app/offers/[slug]/page.tsx', 'OfferClickTracker'], ['app/deals/[slug]/page.tsx', 'DealClickTracker']]) {
    const page = read(file);
    const summary = page.slice(page.indexOf('<ItemSummary'), page.indexOf('</ItemSummary>'));
    assert.ok(summary.includes(`<${tracker}`), file);
    assert.ok(page.indexOf('<h1') < page.indexOf('<ItemSummary'), file);
  }
});

test('the main condition comes from the stored data only', () => {
  const { mainCondition } = loadTs('lib/item-condition.ts');
  assert.equal(mainCondition(null, []), null);
  assert.equal(mainCondition('\nNew customers only.\nMore text', ['USA']), 'New customers only.');
  assert.equal(mainCondition('', ['USA', 'Canada']), 'Only available in USA, Canada');
  assert.equal(mainCondition(undefined, ['A', 'B', 'C', 'D']), 'Only available in A, B, C and 1 more country');
});
