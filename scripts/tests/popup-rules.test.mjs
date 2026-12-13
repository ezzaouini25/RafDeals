// The popup ad must not get in the way on phones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

const store = () => {
  const values = new Map();
  return { getItem: (k) => (values.has(k) ? values.get(k) : null), setItem: (k, v) => values.set(k, String(v)) };
};
const popup = () => fs.readFileSync(path.join(root, 'components/ui/PopupAd.tsx'), 'utf8');

test('the first page of a visit never counts, also after a reload', () => {
  const { pastFirstPage } = loadTs('lib/popup-rules.ts');
  const session = store();
  assert.equal(pastFirstPage(session, '/offers'), false);
  assert.equal(pastFirstPage(session, '/offers'), false);
  assert.equal(pastFirstPage(session, '/offers/a'), true);
  assert.equal(pastFirstPage(session, '/offers'), true);
});

test('half of the scrollable page counts as scrolled; a short page does not', () => {
  const { scrolledHalf } = loadTs('lib/popup-rules.ts');
  assert.equal(scrolledHalf(0, 800, 3000), false);
  assert.equal(scrolledHalf(1099, 800, 3000), false);
  assert.equal(scrolledHalf(1100, 800, 3000), true);
  assert.equal(scrolledHalf(0, 800, 600), false);
});

test('shown once per session', () => {
  const { shownThisSession, markShown } = loadTs('lib/popup-rules.ts');
  const session = store();
  assert.equal(shownThisSession(session), false);
  markShown(session);
  assert.equal(shownThisSession(session), true);
});

test('the popup uses those rules on phones and keeps its delay on larger screens', () => {
  const source = popup();
  assert.match(source, /matchMedia\(PHONE_QUERY\)/);
  assert.match(source, /pastFirstPage\(/);
  assert.match(source, /shownThisSession\(/);
  assert.match(source, /PHONE_STAY_MS/);
  assert.match(source, /scrolledHalf\(/);
  assert.match(source, /333000/);
});

test('the close button is at least 44px, gets the keyboard focus and Escape closes', () => {
  const source = popup();
  const button = source.slice(source.indexOf('ref={closeRef}'), source.indexOf('aria-label="Close popup"'));
  assert.match(button, /\bw-11\b/);
  assert.match(button, /\bh-11\b/);
  assert.match(source, /closeRef\.current\?\.focus\(/);
  assert.match(source, /'Escape'/);
  assert.match(source, /role="dialog"/);
});
