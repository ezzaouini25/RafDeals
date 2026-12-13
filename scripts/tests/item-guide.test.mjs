// Run: node --test scripts/tests/item-guide.test.mjs
//
// The optional "How it works" steps and FAQ of offers and deals: what is accepted, how it is
// stored, what the pages show, and that the site works before the database has the columns.
// The database is a fake.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { afterEach, beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';
import { fakeGuard } from './fake-guard.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const { NextRequest } = nodeRequire('next/server');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const guide = loadTs('lib/item-guide.ts');

const form = (fields) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, String(value));
  return data;
};
const steps = (n, length = 20) => Array.from({ length: n }, (_, i) => `${i + 1}`.padEnd(length, 'x'));
const pairs = (n) => Array.from({ length: n }, (_, i) => ({ question: `Question ${i + 1}?`, answer: `Answer ${i + 1}.` }));

// ---------------------------------------------------------------- the checks

test('the limits are the agreed ones', () => {
  assert.deepEqual({ ...guide.GUIDE_LIMITS }, { steps: 8, step: 200, faqs: 6, question: 150, answer: 600 });
});

test('steps: up to 8 of 200 characters, one line each, empty ones dropped', () => {
  const ok = guide.checkGuideField('how_it_works', JSON.stringify(['  Open   the link ', '', 'Sign up']));
  assert.deepEqual(ok, { ok: true, value: JSON.stringify(['Open the link', 'Sign up']) });
  assert.deepEqual(guide.checkGuideField('how_it_works', '[]'), { ok: true, value: null });
  assert.deepEqual(guide.checkGuideField('how_it_works', ''), { ok: true, value: null });
  assert.equal(guide.checkGuideField('how_it_works', JSON.stringify(steps(8))).ok, true);
  assert.equal(guide.checkGuideField('how_it_works', JSON.stringify(steps(9))).ok, false);
  assert.equal(guide.checkGuideField('how_it_works', JSON.stringify(['x'.repeat(200)])).ok, true);
  assert.equal(guide.checkGuideField('how_it_works', JSON.stringify(['x'.repeat(201)])).ok, false);
});

test('FAQ: up to 6 pairs, question 150, answer 600, both parts required', () => {
  assert.equal(guide.checkGuideField('faq', JSON.stringify(pairs(6))).ok, true);
  assert.equal(guide.checkGuideField('faq', JSON.stringify(pairs(7))).ok, false);
  assert.equal(guide.checkGuideField('faq', JSON.stringify([{ question: 'q'.repeat(150), answer: 'a'.repeat(600) }])).ok, true);
  assert.equal(guide.checkGuideField('faq', JSON.stringify([{ question: 'q'.repeat(151), answer: 'a' }])).ok, false);
  assert.equal(guide.checkGuideField('faq', JSON.stringify([{ question: 'q', answer: 'a'.repeat(601) }])).ok, false);
  assert.match(guide.checkGuideField('faq', JSON.stringify([{ question: 'Only a question', answer: '' }])).error, /needs both/);
  assert.deepEqual(guide.checkGuideField('faq', JSON.stringify([{ question: '', answer: '' }])), { ok: true, value: null });
  // an answer keeps its line breaks
  const stored = guide.checkGuideField('faq', JSON.stringify([{ question: 'Q?', answer: 'one\r\ntwo\n\n\n\nthree' }]));
  assert.deepEqual(JSON.parse(stored.value), [{ question: 'Q?', answer: 'one\ntwo\n\nthree' }]);
});

test('no markup and no control characters, anywhere', () => {
  for (const bad of ['<b>x</b>', 'a > b', 'x<', '<script>alert(1)</script>']) {
    assert.equal(guide.checkGuideField('how_it_works', JSON.stringify([bad])).ok, false, bad);
    assert.equal(guide.checkGuideField('faq', JSON.stringify([{ question: bad, answer: 'a' }])).ok, false, bad);
    assert.equal(guide.checkGuideField('faq', JSON.stringify([{ question: 'q', answer: bad }])).ok, false, bad);
  }
  assert.equal(guide.checkGuideField('how_it_works', JSON.stringify(['a\u0000b'])).ok, false);
  assert.equal(guide.checkGuideField('how_it_works', JSON.stringify(['a\u0007b'])).ok, false);
});

test('anything that is not the expected shape is refused', () => {
  for (const bad of ['not json', '{}', '"text"', '[1]', '[null]', '[["a"]]']) {
    assert.equal(guide.checkGuideField('how_it_works', bad).ok, false, bad);
  }
  for (const bad of ['not json', '{}', '["text"]', '[null]', '[[]]']) {
    assert.equal(guide.checkGuideField('faq', bad).ok, false, bad);
  }
});

test('a form is read field by field: unsent fields are left alone, empty ones become NULL', () => {
  assert.deepEqual(guide.readGuideFields({ get: () => null }), { values: [] });
  const read = guide.readGuideFields({ get: (name) => ({ how_it_works: '[]', faq: JSON.stringify(pairs(1)) })[name] ?? null });
  assert.deepEqual(read.values.map(([name]) => name), ['how_it_works', 'faq']);
  assert.equal(read.values[0][1], null);
  assert.deepEqual(JSON.parse(read.values[1][1]), pairs(1));
  assert.match(guide.readGuideFields({ get: () => new Blob(['x']) }).error, /must be text/);
});

test('what a page shows is only what is stored and valid', () => {
  assert.deepEqual(guide.stepsOf(JSON.stringify(['One', 'Two'])), ['One', 'Two']);
  assert.deepEqual(guide.stepsOf(null), []);
  assert.deepEqual(guide.stepsOf('garbage'), []);
  assert.deepEqual(guide.stepsOf(JSON.stringify(['<b>x</b>'])), [], 'a hand-edited row cannot put markup on the page');
  assert.deepEqual(guide.stepsOf(JSON.stringify(steps(9))), []);
  assert.deepEqual(guide.stepsOf(JSON.stringify([1, 'Two'])), ['Two']);
  assert.deepEqual(guide.faqOf(JSON.stringify(pairs(2))), pairs(2));
  assert.deepEqual(guide.faqOf(JSON.stringify([{ question: '<i>q</i>', answer: 'a' }])), []);
  assert.deepEqual(guide.faqOf(undefined), []);
});

test('the admin form helpers match the server', () => {
  assert.equal(guide.guideFrom({ title: 'x' }), null, 'no columns: no form parts');
  assert.deepEqual(guide.guideFrom({ how_it_works: null, faq: null }), { steps: [], faq: [] });
  assert.deepEqual(guide.guideFrom({ how_it_works: JSON.stringify(['A']), faq: JSON.stringify(pairs(1)) }), { steps: ['A'], faq: pairs(1) });
  assert.equal(guide.guideProblem({ steps: steps(9), faq: [] }) !== null, true);
  assert.equal(guide.guideProblem({ steps: ['ok'], faq: pairs(1) }), null);
  assert.deepEqual(guide.guideToForm({ steps: ['A', ' '], faq: [] }), { how_it_works: '["A"]', faq: '[]' });
});

// ---------------------------------------------------------------- the migration

test('the migration adds the two columns to both tables, and the rollback drops them', () => {
  const up = read('docs/migrations/2026-12-reward-payment-fields.sql');
  const down = read('docs/migrations/2026-12-reward-payment-fields.rollback.sql');
  assert.equal(up.match(/ADD COLUMN how_it_works TEXT NULL/g).length, 2);
  assert.equal(up.match(/ADD COLUMN faq TEXT NULL/g).length, 2);
  assert.equal(down.match(/DROP COLUMN how_it_works/g).length, 2);
  assert.equal(down.match(/DROP COLUMN faq/g).length, 2);
});

// ---------------------------------------------------------------- the admin routes

let withColumns;
let queries;
const real = { log: console.log, warn: console.warn, error: console.error };
beforeEach(() => {
  queries = [];
  console.log = console.warn = console.error = () => {};
});
afterEach(() => Object.assign(console, real));

const pool = {
  execute: async (sql, params = []) => {
    const text = sql.replace(/\s+/g, ' ').trim();
    queries.push({ sql: text, params });
    if (text.includes('information_schema')) {
      const rows = [];
      for (const table of ['offers', 'deals']) {
        if (withColumns.reward) {
          for (const column of ['reward_type', 'reward_amount', 'reward_unit', 'main_condition', 'audience', 'eligible_regions', 'payment_methods', 'reward_delivery']) rows.push({ table_name: table, column_name: column });
          if (table === 'deals') rows.push({ table_name: table, column_name: 'promo_code' });
        }
        if (withColumns.guide) for (const column of ['how_it_works', 'faq']) rows.push({ table_name: table, column_name: column });
        for (const column of ['created_by', 'review_status', 'review_note']) rows.push({ table_name: table, column_name: column });
      }
      return [rows];
    }
    if (/^SELECT \* FROM (offers|deals) WHERE id/.test(text)) return [[{ id: 4, title: 'T', slug: 't', is_active: 0, created_by: 7, review_status: 'pending', cover_image: null }]];
    if (/^SELECT id FROM (offers|deals) WHERE slug/.test(text)) return [[]];
    return [{ affectedRows: 1, insertId: 9 }];
  },
};
const fakesFor = (role) => ({
  'next/cache': { revalidatePath() {}, revalidateTag() {} },
  '@/lib/db': { __esModule: true, default: pool },
  '@/lib/admin-guard': fakeGuard(role, { rolesActive: true, id: 7 }),
  '@/lib/audit': { audit: async () => {}, editAction: () => 'edited' },
  '@/lib/revalidate': new Proxy({}, { get: () => () => {} }),
  '@vercel/blob': { del: async () => {}, put: async () => ({ url: '' }) },
  '@/lib/upload': { deleteImage: async () => {} },
});
const load = (route, role = 'admin') => loadTs(`app/api/admin/${route}/route.ts`, fakesFor(role));
const BASE = { title: 'Title', slug: 'a-slug', content: '<p>x</p>', offer_link: 'https://example.invalid/x' };
const GUIDE = { how_it_works: JSON.stringify(['Open the link', 'Sign up']), faq: JSON.stringify(pairs(2)) };
const post = (route, role, fields) =>
  load(route, role).POST(new NextRequest(`http://localhost/api/admin/${route}`, { method: 'POST', body: form({ ...BASE, ...fields }) }));
const put = (route, role, fields) =>
  load(route, role).PUT(new NextRequest(`http://localhost/api/admin/${route}`, { method: 'PUT', body: form({ id: 4, ...fields }) }));
const inserted = () => {
  const { sql, params } = queries.find((q) => q.sql.startsWith('INSERT INTO'));
  const columns = sql.match(/\(([^)]*)\) VALUES/)[1].split(',').map((c) => c.trim());
  assert.equal(columns.length, (sql.match(/VALUES \(([^)]*)\)/)[1].match(/\?/g) ?? []).length, 'one value per column');
  return Object.fromEntries(columns.map((column, i) => [column, params[i]]));
};
const updated = () => {
  const { sql, params } = queries.find((q) => /^UPDATE (offers|deals) SET/.test(q.sql));
  const set = sql.match(/SET (.*) WHERE/)[1].split(', ').map((part) => part.split(' ')[0]);
  return Object.fromEntries(set.map((column, i) => [column, params[i]]));
};

for (const route of ['offers', 'deals']) {
  test(`${route}: without the columns the fields are ignored and the save works as before`, async () => {
    withColumns = { reward: true, guide: false };
    const response = await post(route, 'admin', GUIDE);
    assert.equal(response.status, 200);
    const row = inserted();
    assert.ok(!('how_it_works' in row) && !('faq' in row));
    assert.equal((await put(`${route}/edit`, 'admin', { title: 'x', ...GUIDE })).status, 200);
    assert.ok(!('how_it_works' in updated()));
  });

  test(`${route}: with the columns a create stores both as checked JSON, even without the reward columns`, async () => {
    for (const reward of [true, false]) {
      withColumns = { reward, guide: true };
      queries = [];
      const response = await post(route, 'admin', { ...GUIDE, how_it_works: JSON.stringify(['  Open   the link ', '', 'Sign up']) });
      assert.equal(response.status, 200);
      const row = inserted();
      assert.deepEqual(JSON.parse(row.how_it_works), ['Open the link', 'Sign up']);
      assert.deepEqual(JSON.parse(row.faq), pairs(2));
      assert.equal('reward_type' in row, false, 'the reward fields were not sent');
    }
  });

  test(`${route}: a create with a bad value is 400 and writes nothing`, async () => {
    withColumns = { reward: true, guide: true };
    for (const bad of [
      { how_it_works: JSON.stringify(steps(9)) }, { how_it_works: JSON.stringify(['<b>x</b>']) }, { how_it_works: 'not json' },
      { faq: JSON.stringify(pairs(7)) }, { faq: JSON.stringify([{ question: 'q', answer: 'a'.repeat(601) }]) }, { faq: JSON.stringify([{ question: 'q', answer: '' }]) },
    ]) {
      queries = [];
      const response = await post(route, 'admin', bad);
      assert.equal(response.status, 400, JSON.stringify(bad).slice(0, 80));
      assert.ok(!queries.some((q) => q.sql.startsWith('INSERT')));
    }
  });

  test(`${route}: an editor can fill them, and the item still waits unpublished`, async () => {
    withColumns = { reward: true, guide: true };
    const response = await post(route, 'editor', { ...GUIDE, is_active: 'true' });
    assert.equal(response.status, 200);
    const row = inserted();
    assert.deepEqual(JSON.parse(row.how_it_works), ['Open the link', 'Sign up']);
    assert.equal(row.is_active, 0);
    assert.equal(row.review_status, 'pending');
  });

  test(`${route}/edit: an update stores them, empty ones become NULL, bad ones are 400`, async () => {
    withColumns = { reward: true, guide: true };
    const response = await put(`${route}/edit`, 'admin', { title: 'New', how_it_works: '[]', faq: JSON.stringify(pairs(1)) });
    assert.equal(response.status, 200, await response.clone().text());
    const set = updated();
    assert.equal(set.how_it_works, null);
    assert.deepEqual(JSON.parse(set.faq), pairs(1));

    queries = [];
    assert.equal((await put(`${route}/edit`, 'admin', { how_it_works: JSON.stringify(['<i>x</i>']) })).status, 400);
    assert.ok(!queries.some((q) => q.sql.startsWith('UPDATE')));
  });

  test(`${route}: the list says whether the form should show the parts`, async () => {
    withColumns = { reward: true, guide: true };
    const rows = (sql) => (/COUNT\(/.test(sql) ? [[{ total: 0, count: 0 }]] : [[]]);
    const get = async () => {
      const mod = loadTs(`app/api/admin/${route}/route.ts`, { ...fakesFor('admin'), '@/lib/db': { __esModule: true, default: { execute: async (sql, params) => (/information_schema/.test(sql) ? pool.execute(sql, params) : rows(sql)) } } });
      return (await mod.GET(new NextRequest(`http://localhost/api/admin/${route}?limit=1`))).json();
    };
    assert.equal((await get()).guideFields, true);
    withColumns = { reward: true, guide: false };
    assert.equal((await get()).guideFields, undefined);
  });
}

// ---------------------------------------------------------------- the public pages

test('the item pages show the steps and the FAQ after the description and before "Terms we checked"', () => {
  for (const page of ['app/offers/[slug]/page.tsx', 'app/deals/[slug]/page.tsx']) {
    const source = read(page);
    const guideAt = source.indexOf('<ItemGuide item=');
    const termsAt = source.indexOf('<TermsChecked item=');
    assert.ok(guideAt > 0 && termsAt > guideAt, page);
    assert.ok(source.indexOf('parse(') < guideAt, 'after the description');
  }
});

test('the component shows nothing without content, uses <details> and adds no structured data', () => {
  const source = read('components/ui/ItemGuide.tsx');
  assert.match(source, /if \(steps\.length === 0 && faq\.length === 0\) return null/);
  assert.match(source, /<details/);
  assert.match(source, /<ol/);
  assert.doesNotMatch(source, /use client|useState|dangerouslySetInnerHTML|application\/ld\+json/);
  for (const file of ['lib/structured-data.ts', 'components/ui/ItemGuide.tsx', 'app/offers/[slug]/page.tsx', 'app/deals/[slug]/page.tsx']) {
    assert.doesNotMatch(read(file), /FAQPage|HowTo/, file);
  }
});

test('the forms offer both parts only when the database has the columns', () => {
  for (const page of ['offers/new', 'offers/edit/[id]', 'deals/new', 'deals/edit/[id]']) {
    const source = read(`app/admin/${page}/page.tsx`);
    assert.match(source, /useState<GuideValues \| null>\(null\)/, page);
    assert.match(source, /\{guide && <HowItWorksSection/, page);
    assert.match(source, /\{guide && <FaqSection/, page);
    assert.match(source, /if \(guide\) Object\.entries\(guideToForm\(guide\)\)/, page);
    assert.match(source, /guideProblem\(guide\)/, page);
  }
  const parts = read('components/admin/GuideFormParts.tsx');
  assert.match(parts, /Add a step/);
  assert.match(parts, /Add a question/);
  assert.match(parts, /Move step/);
  assert.match(parts, /Remove step/);
  assert.match(parts, /GUIDE_LIMITS\.step/);
});
