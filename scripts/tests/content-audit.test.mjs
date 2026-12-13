// The audit: read-only, and the findings it makes. In-memory fake database only.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fakeDb } from './fake-sql.mjs';
import { run, selectOnly, MAX_ROWS } from '../audit-content.mjs';
import { analyse, brandSpellings, duplicatePairs, externalLinksWithoutMarker, riskyPhrases, toCsv, wordCount } from '../lib/content-audit.mjs';

test('only one SELECT is accepted', () => {
  assert.equal(selectOnly('SELECT * FROM offers;'), 'SELECT * FROM offers');
  for (const sql of ['UPDATE offers SET title = 1', 'DELETE FROM offers', 'DROP TABLE offers', 'INSERT INTO offers VALUES (1)', 'SELECT 1; DROP TABLE offers', 'ALTER TABLE offers ADD x INT', '  update offers set a=1', 'SELECT * INTO OUTFILE \'x\' FROM offers', 'SHOW TABLES']) {
    assert.throws(() => selectOnly(sql), /SELECT|one statement/, sql);
  }
});

test('the audit run sends only SELECT statements, at most 500 rows a table, and writes the two files', async () => {
  const db = fakeDb();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-'));
  const out = [];
  const result = await run({ connect: async () => db, out: (l) => out.push(l), root, date: '2026-12-12' });
  assert.ok(db.calls.length >= 5);
  for (const { sql } of db.calls) { assert.match(sql, /^SELECT /); assert.match(sql, new RegExp(`LIMIT ${MAX_ROWS}$`)); }
  assert.ok(fs.existsSync(path.join(root, 'reports', 'content-audit.md')));
  assert.ok(fs.existsSync(path.join(root, 'reports', 'content-audit.csv')));
  assert.ok(Array.isArray(result.findings));
  assert.ok(!out.join('\n').match(/password|hash/i));
});

test('--snapshot saves the five content tables under backups/ and still only selects', async () => {
  const db = fakeDb();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-'));
  await run({ connect: async () => db, out: () => {}, root, date: '2026-12-12', snapshot: true });
  const saved = JSON.parse(fs.readFileSync(path.join(root, 'backups', 'content-snapshot-2026-12-12.json'), 'utf8'));
  assert.deepEqual(Object.keys(saved), ['offers', 'deals', 'articles', 'categories', 'legalPages']);
  assert.equal(saved.offers.length, 2);
  assert.ok(db.calls.every((c) => /^SELECT /.test(c.sql)));
  assert.match(fs.readFileSync(path.join(import.meta.dirname, '..', '..', '.gitignore'), 'utf8'), /^backups\/$/m);
});

test('the md and csv never carry a password hash or any account column', async () => {
  const db = fakeDb();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-'));
  await run({ connect: async () => db, out: () => {}, root });
  const text = fs.readFileSync(path.join(root, 'reports', 'content-audit.md'), 'utf8') + fs.readFileSync(path.join(root, 'reports', 'content-audit.csv'), 'utf8');
  assert.ok(!/password_hash|owner/.test(text));
  assert.ok(!db.calls.some((c) => /\busers\b/i.test(c.sql)));
});

test('risky phrases are found as whole words', () => {
  assert.deepEqual(riskyPhrases('<p>Guaranteed results, risk-free, and 100% safe. A secret tip.</p>').sort(), ['100%', 'guaranteed', 'risk-free', 'secret'].sort());
  assert.deepEqual(riskyPhrases('We earn $50 and get rich quick. Easy money, no risk, instant cash, a hack.').sort(), ['earn $', 'get rich', 'easy money', 'no risk', 'instant cash', 'hack'].sort());
  assert.deepEqual(riskyPhrases('This is a shack on the beach. Not guaranteeed.'), []);
  assert.deepEqual(riskyPhrases('<p>Plain and honest text about a savings account.</p>'), []);
});

test('a negated risky phrase is only a note, and the hit carries its context', () => {
  const r = analyse({ categories: [{ id: 1, name: 'c', slug: 'c', is_active: 1 }], offers: [
    { id: 1, title: 'A', slug: 'a', content: '<p>Results are not guaranteed, and there is no guarantee. Nothing is risk-free here.</p>', category_id: 1, is_active: 1 },
    { id: 2, title: 'B', slug: 'b', content: '<p>You get guaranteed returns on every deposit.</p>', category_id: 1, is_active: 1 },
  ], deals: [], articles: [], legalPages: [] });
  const one = r.findings.filter((f) => f.id === 1 && f.kind.startsWith('risky'));
  assert.ok(one.every((f) => f.priority === 3), 'honest wording is not a priority-1 problem');
  assert.ok(one.some((f) => f.kind.includes('negated')));
  const two = r.findings.find((f) => f.id === 2 && f.kind === 'risky phrase');
  assert.equal(two.priority, 1);
  assert.match(two.detail, /guaranteed returns on every deposit/);
});

test('wrong brand spellings are found, the right one and web addresses are not', () => {
  assert.deepEqual(brandSpellings('<p>Welcome to RafDeals. Visit rafdeals.com or write to hello@rafdeals.com. https://www.rafdeals.com/legal</p>'), []);
  assert.deepEqual(brandSpellings('Raf Deals and rafdeal and RAFDEALS and Rafdeals.').sort(), ['RAFDEALS', 'Raf Deals', 'Rafdeals', 'rafdeal'].sort());
  assert.deepEqual(brandSpellings('<a href="https://rafdeals.com">link</a> We, RafDeals.'), []);
});

test('external links need rel sponsored (or nofollow); links to the site do not', () => {
  assert.deepEqual(externalLinksWithoutMarker('<a href="https://rafdeals.com/legal/terms">x</a><a href="/about">y</a>'), []);
  assert.deepEqual(externalLinksWithoutMarker('<a href="https://shop.example/x" rel="sponsored noopener">x</a>'), []);
  assert.deepEqual(externalLinksWithoutMarker('<a href="https://shop.example/x">x</a><a href="http://b.example">y</a>'), ['https://shop.example/x', 'http://b.example']);
});

test('duplicated text is found and names both items', () => {
  const sentence = 'Open the account with your email address then verify your identity and make the first deposit to unlock the welcome bonus within thirty days of signing up for the service';
  const items = [
    { table: 'offers', id: 1, title: 'A', content: `<p>${sentence}</p>` },
    { table: 'offers', id: 2, title: 'B', content: `<p>${sentence}</p>` },
    { table: 'offers', id: 3, title: 'C', content: '<p>Something quite different about travel points, flights, hotels, lounges and how a card can earn miles on everyday purchases at shops</p>' },
  ];
  const pairs = duplicatePairs(items);
  assert.equal(pairs.length, 1);
  assert.deepEqual([pairs[0].a.id, pairs[0].b.id], [1, 2]);
  assert.equal(wordCount('<p>one two <b>three</b></p>'), 3);
});

const long = (n, tag = 'word') => Array.from({ length: n }, (_, i) => `${tag}${i}`).join(' ');
const sample = () => ({
  categories: [{ id: 1, name: 'Finance', slug: 'finance', is_active: 1, for_offers: 1, for_deals: 1, for_articles: 0 }, { id: 2, name: 'Empty', slug: 'empty', is_active: 1, for_offers: 1, for_deals: 0, for_articles: 0 }],
  offers: [
    { id: 1, title: 'Good offer', slug: 'good', content: `<p>${long(200)}</p>`, meta_title: 'x'.repeat(55), meta_description: 'y'.repeat(130), category_id: 1, is_active: 1, views: 9 },
    { id: 2, title: 'Same title', slug: 's1', content: '<p>Guaranteed. Raf Deals pays.</p>', meta_description: '', category_id: null, is_active: 1, views: 100 },
    { id: 3, title: 'Same title', slug: 's2', content: `<p>${long(200, 'other')} <a href="https://m.example/x">go</a></p>`, meta_description: 'z'.repeat(130), category_id: 1, is_active: 0, views: 1 },
  ],
  deals: [], articles: [],
  legalPages: [
    { id: 1, title: 'Terms', slug: 'terms-of-service', content: `<p>${long(200)} see <a href="/lega/affiliate-disclosure">here</a> earnmoney support@x.com</p>`, is_published: 1 },
    { id: 2, title: 'Privacy', slug: 'privacy-policy', content: `<p>${long(200)}</p>`, is_published: 0 },
  ],
});

test('the findings: priorities, kinds, legal pages and categories', () => {
  const r = analyse(sample());
  const has = (kind, table, id) => r.findings.some((f) => f.kind === kind && f.table === table && (id === undefined || f.id === id));
  assert.ok(has('risky phrase', 'offers', 2));
  assert.ok(has('brand spelling', 'offers', 2));
  assert.ok(has('missing meta description', 'offers', 2));
  assert.ok(has('missing category', 'offers', 2));
  assert.ok(has('thin text', 'offers', 2));
  assert.ok(has('duplicate title', 'offers', 2) && has('duplicate title', 'offers', 3));
  assert.ok(has('external link without sponsored marker', 'offers', 3));
  assert.ok(has('broken legal link', 'legal_pages', 1));
  assert.ok(has('old brand name "earnmoney"', 'legal_pages', 1));
  assert.ok(has('old contact address "support@"', 'legal_pages', 1));
  assert.ok(has('legal page unpublished', 'legal_pages', 2));
  assert.equal(r.findings.filter((f) => f.kind === 'legal page missing').length, 4);
  assert.ok(has('empty category', 'categories', 2));
  assert.ok(!has('empty category', 'categories', 1));
  assert.ok(r.findings.filter((f) => f.kind === 'risky phrase')[0].priority === 1);
  assert.equal(r.findings.find((f) => f.kind === 'thin text').priority, 2);
  assert.ok(!r.findings.some((f) => f.table === 'offers' && f.id === 1 && f.priority < 3), 'the good offer has only P3 notes');
  assert.deepEqual([r.candidates[0].table, r.candidates[0].id], ['legal_pages', 1], 'three priority-1 problems rank first');
  assert.ok(r.candidates.some((c) => c.table === 'offers' && c.id === 2));
  assert.ok(r.candidates.length <= 15);
  assert.ok(r.findings.every((f, i, a) => i === 0 || a[i - 1].priority <= f.priority));
});

test('terms fields are only checked when their columns exist', () => {
  const without = analyse(sample());
  assert.ok(!without.findings.some((f) => f.kind === 'missing main condition'));
  assert.ok(without.info.missingColumns.includes('offers.main_condition'));
  const data = sample();
  data.offers = data.offers.map((o) => ({ ...o, main_condition: '', payment_methods: null, requirements: '' }));
  const withColumns = analyse(data);
  assert.ok(withColumns.findings.some((f) => f.kind === 'missing main condition'));
  assert.ok(withColumns.findings.some((f) => f.kind === 'missing payment methods'));
});

test('the CSV has one line per finding and quotes commas', () => {
  const csv = toCsv(analyse(sample()));
  assert.equal(csv.trim().split('\n').length, analyse(sample()).findings.length + 1);
  assert.match(csv, /^priority,table,id,title,slug,problem,detail/);
});
