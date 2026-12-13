// Run: node --test scripts/tests/reward-fields.test.mjs
//
// The structured reward, audience, payment and delivery fields: the fixed vocabulary, the
// headline that is built from them, and how the admin routes store them before and after the
// database change. The database is a fake.

import assert from 'node:assert/strict';
import path from 'node:path';
import test, { afterEach, beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';
import { fakeGuard } from './fake-guard.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const { NextRequest } = nodeRequire('next/server');

const vocab = loadTs('lib/offer-vocab.ts');
const display = loadTs('lib/offer-display.ts');
const fields = loadTs('lib/reward-fields.ts');

// ---------------------------------------------------------------- vocabulary

test('the vocabulary has the agreed words and no duplicates', () => {
  const words = (list) => list.map((choice) => choice.value);
  assert.deepEqual(words(vocab.REWARD_TYPES), ['signup_bonus', 'cashback', 'discount', 'free_trial', 'referral_reward', 'coupon_code', 'free_shipping', 'points', 'other']);
  assert.deepEqual(words(vocab.REWARD_UNITS), ['USD', 'EUR', 'GBP', 'PERCENT', 'DAYS', 'POINTS']);
  assert.deepEqual(words(vocab.AUDIENCES), ['new_customers', 'existing_customers', 'everyone']);
  assert.deepEqual(words(vocab.PAYMENT_METHODS), ['card', 'debit_card', 'paypal', 'bank_transfer', 'direct_debit', 'apple_pay', 'google_pay', 'gift_card', 'crypto', 'cash']);
  assert.deepEqual(words(vocab.REWARD_DELIVERY), ['account_credit', 'statement_credit', 'bank_deposit', 'paypal', 'gift_card', 'points', 'coupon', 'check']);
  for (const list of [vocab.REWARD_TYPES, vocab.REWARD_UNITS, vocab.AUDIENCES, vocab.PAYMENT_METHODS, vocab.REWARD_DELIVERY]) {
    assert.equal(new Set(words(list)).size, list.length);
    for (const choice of list) assert.match(choice.label, /^[^<>]+$/);
  }
});

test('lists keep only known words, in vocabulary order, once each', () => {
  assert.deepEqual(vocab.checkList('paypal, card,paypal', vocab.PAYMENT_METHODS, 'Payment methods'), { ok: true, value: 'card,paypal' });
  assert.deepEqual(vocab.checkList('', vocab.PAYMENT_METHODS, 'Payment methods'), { ok: true, value: null });
  for (const bad of ['card,bitcoin', '<script>', 'CARD', 'card;paypal', 'card paypal']) {
    assert.equal(vocab.checkList(bad, vocab.PAYMENT_METHODS, 'Payment methods').ok, false, bad);
  }
});

test('regions are country codes or GLOBAL alone', () => {
  assert.deepEqual(vocab.checkRegions('us, ca ,US'), { ok: true, value: 'US,CA' });
  assert.deepEqual(vocab.checkRegions('global'), { ok: true, value: 'GLOBAL' });
  assert.deepEqual(vocab.checkRegions(''), { ok: true, value: null });
  for (const bad of ['GLOBAL,US', 'USA', 'U', '<b>US</b>', 'US;CA', '12']) assert.equal(vocab.checkRegions(bad).ok, false, bad);
});

test('amounts, conditions and promo codes are checked and never carry markup', () => {
  assert.deepEqual(vocab.checkAmount('300'), { ok: true, value: '300' });
  assert.deepEqual(vocab.checkAmount('12.50'), { ok: true, value: '12.50' });
  assert.deepEqual(vocab.checkAmount(''), { ok: true, value: null });
  for (const bad of ['-5', '1e3', '$300', '12,50', '1.234', '999999999', 'abc']) assert.equal(vocab.checkAmount(bad).ok, false, bad);

  assert.deepEqual(vocab.checkCondition('  after $500   spending within 90 days '), { ok: true, value: 'after $500 spending within 90 days' });
  assert.equal(vocab.checkCondition('<b>after</b> $500').ok, false);
  assert.equal(vocab.checkCondition('x'.repeat(256)).ok, false);
  assert.equal(vocab.checkCondition('x'.repeat(255)).ok, true);

  assert.deepEqual(vocab.checkPromoCode(' SAVE-20_now '), { ok: true, value: 'SAVE-20_now' });
  for (const bad of ['SAVE 20', '<x>', '-SAVE', 'a'.repeat(41), 'sa;ve']) assert.equal(vocab.checkPromoCode(bad).ok, false, bad);
});

// ---------------------------------------------------------------- headline

test('the headline is built from what exists and never says "up to"', () => {
  const line = display.rewardLine;
  assert.equal(line({ reward_type: 'signup_bonus', reward_amount: '300.00', reward_unit: 'USD', main_condition: 'after $500 spending within 90 days' }), 'Signup bonus: $300 after $500 spending within 90 days');
  assert.equal(line({ reward_type: 'cashback', reward_amount: 5, reward_unit: 'PERCENT' }), 'Cashback: 5%');
  assert.equal(line({ reward_type: 'free_shipping', main_condition: 'on orders over $50' }), 'Free shipping on orders over $50');
  assert.equal(line({ reward_type: 'free_trial', reward_amount: 30, reward_unit: 'DAYS' }), 'Free trial: 30 days');
  assert.equal(line({ reward_type: 'points', reward_amount: 5000, reward_unit: 'POINTS' }), 'Points: 5,000 points');
  assert.equal(line({ reward_type: 'discount', reward_amount: '12.5', reward_unit: 'EUR' }), 'Discount: €12.50');
  assert.equal(line({ reward_amount: 20, reward_unit: 'GBP', main_condition: 'on your first order' }), '£20 on your first order');
  assert.equal(line({ reward_type: 'coupon_code' }), 'Coupon code');
  assert.equal(line({ reward_type: 'signup_bonus', reward_amount: 0, reward_unit: 'USD' }), 'Signup bonus: $0');

  // nothing to say about a reward: the caller keeps the old text
  assert.equal(line({}), null);
  assert.equal(line({ main_condition: 'only a condition' }), null);
  assert.equal(line({ reward_type: 'not-in-the-list' }), null);

  for (const text of ['Earn up to', 'up to']) {
    for (const type of vocab.REWARD_TYPES) {
      assert.doesNotMatch(line({ reward_type: type.value, reward_amount: 10, reward_unit: 'USD', main_condition: 'x' }) ?? '', new RegExp(text, 'i'));
    }
  }
});

test('money is formatted by one helper, never joined by hand', () => {
  assert.equal(display.formatAmount(300, 'USD'), '$300');
  assert.equal(display.formatAmount('1234.5', 'USD'), '$1,234.50');
  assert.equal(display.formatAmount(1, 'DAYS'), '1 day');
  assert.equal(display.formatAmount(1, 'POINTS'), '1 point');
  assert.equal(display.formatAmount(7, null), '7');
  assert.equal(display.formatAmount(null, 'USD'), null);
  assert.equal(display.formatAmount('abc', 'USD'), null);
  assert.equal(display.formatAmount(-3, 'USD'), null);
  assert.doesNotMatch(display.formatAmount(300, 'USD'), /\$\$/);
});

test('with no structured fields the old text is used exactly as stored', () => {
  assert.deepEqual(display.rewardText({ payout_amount: '$5 to $10', pay_name: 'Payout' }), { text: '$5 to $10', structured: false });
  assert.deepEqual(display.rewardText({ payout_amount: null }), { text: null, structured: false });
  assert.deepEqual(display.rewardText({ payout_amount: 'old', reward_type: 'cashback', reward_amount: 5, reward_unit: 'PERCENT' }), { text: 'Cashback: 5%', structured: true });
});

test('chips appear only with data: type, payment methods, region', () => {
  assert.deepEqual(display.itemChips({}), []);
  assert.deepEqual(display.itemChips({ reward_type: 'cashback', payment_methods: 'card,paypal,crypto', eligible_regions: 'US,CA' }, (c) => c).map((c) => c.text), ['Cashback', 'Credit card +2', 'US, CA']);
  assert.deepEqual(display.itemChips({ country: 'US,CA,GB,DE,FR' }).map((c) => c.text), ['5 countries'], 'old items show their old country list');
  assert.deepEqual(display.itemChips({ eligible_regions: 'GLOBAL' }).map((c) => c.text), ['Global']);
  assert.ok(display.itemChips({ reward_type: 'cashback', payment_methods: 'card', eligible_regions: 'US' }).length <= 3);
});

test('item facts list only the rows that have a value', () => {
  assert.deepEqual(display.itemFacts({}), []);
  const facts = display.itemFacts({ audience: 'new_customers', payment_methods: 'card,paypal', reward_delivery: 'bank_deposit', cost_note: '$12 a month' });
  assert.deepEqual(facts.map((f) => f.label), ['Who can get it', 'Payment methods', 'Reward arrives as', 'Cost note']);
  assert.equal(facts[1].value, 'Credit card, PayPal');
});

// ---------------------------------------------------------------- reading a form

const form = (entries) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.append(key, value);
  return data;
};

test('a form is read field by field: unsent fields are left alone, empty ones become NULL', () => {
  const read = fields.readRewardFields(form({ reward_type: 'cashback', reward_amount: '', payment_methods: 'paypal,card' }), 'offers');
  assert.deepEqual(read.values, [['reward_type', 'cashback'], ['reward_amount', null], ['payment_methods', 'card,paypal']]);
});

test('promo_code is a deals-only field', () => {
  assert.equal(fields.readRewardFields(form({ promo_code: 'SAVE20' }), 'offers').values.length, 0);
  assert.deepEqual(fields.readRewardFields(form({ promo_code: 'SAVE20' }), 'deals').values, [['promo_code', 'SAVE20']]);
});

test('unknown words, markup and mismatched amounts are refused with a specific message', () => {
  const bad = (entries, table = 'offers') => fields.readRewardFields(form(entries), table).error;
  assert.match(bad({ reward_type: 'free_money' }), /Reward type/);
  assert.match(bad({ reward_unit: 'BTC' }), /Reward unit/);
  assert.match(bad({ audience: 'kids' }), /Audience/);
  assert.match(bad({ payment_methods: 'card,<script>' }), /Payment methods/);
  assert.match(bad({ reward_delivery: 'cash' }), /Reward delivery/);
  assert.match(bad({ eligible_regions: 'USA' }), /Regions/);
  assert.match(bad({ main_condition: '<img src=x onerror=1>' }), /Main condition/);
  assert.match(bad({ reward_amount: 'ten' }), /Reward amount/);
  assert.match(bad({ reward_unit: 'USD', reward_amount: '' }), /needs a reward amount/);
  assert.match(bad({ reward_unit: 'PERCENT', reward_amount: '150' }), /more than 100/);
  assert.match(bad({ promo_code: 'a b' }, 'deals'), /Promo code/);
  assert.match(bad({ reward_type: new File(['x'], 'x.txt') }), /must be text/);
});

// ---------------------------------------------------------------- the routes, before and after the migration

let withColumns;
let queries;
const real = { log: console.log, warn: console.warn, error: console.error };
beforeEach(() => {
  queries = [];
  console.log = console.warn = console.error = () => {};
});
afterEach(() => Object.assign(console, real));

const ITEM_COLUMNS = ['expires_at', 'requirements', 'cost_note', 'last_checked_at', 'checked_by'];
const REWARD_COLUMNS = ['reward_type', 'reward_amount', 'reward_unit', 'main_condition', 'audience', 'eligible_regions', 'payment_methods', 'reward_delivery', 'promo_code'];

const pool = {
  execute: async (sql, params = []) => {
    const text = sql.replace(/\s+/g, ' ').trim();
    queries.push({ sql: text, params });
    if (text.includes('information_schema')) {
      const rows = [];
      for (const table of ['offers', 'deals']) {
        for (const column of REWARD_COLUMNS) if (withColumns.reward && (column !== 'promo_code' || table === 'deals')) rows.push({ table_name: table, column_name: column });
        for (const column of ITEM_COLUMNS) if (withColumns.item) rows.push({ table_name: table, column_name: column });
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
const REWARD = {
  reward_type: 'signup_bonus', reward_amount: '300', reward_unit: 'USD', main_condition: 'after $500 spending within 90 days',
  audience: 'new_customers', eligible_regions: 'US,CA', payment_methods: 'card,paypal', reward_delivery: 'bank_deposit',
};
const post = (route, role, fieldsToSend) =>
  load(route, role).POST(new NextRequest(`http://localhost/api/admin/${route}`, { method: 'POST', body: form({ ...BASE, ...fieldsToSend }) }));
const put = (route, role, fieldsToSend) =>
  load(route, role).PUT(new NextRequest(`http://localhost/api/admin/${route}`, { method: 'PUT', body: form({ id: 4, ...fieldsToSend }) }));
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

for (const [route, table] of [['offers', 'offers'], ['deals', 'deals']]) {
  test(`${route}: before the migration the reward fields are ignored and the save works as before`, async () => {
    withColumns = { reward: false, item: true };
    const response = await post(route, 'admin', { ...REWARD, promo_code: 'SAVE20' });
    assert.equal(response.status, 200);
    const row = inserted();
    for (const column of REWARD_COLUMNS) assert.ok(!(column in row), column);
  });

  test(`${route}: after the migration a create stores them, checked and in a fixed form`, async () => {
    withColumns = { reward: true, item: true };
    const response = await post(route, 'admin', { ...REWARD, payment_methods: 'paypal,card', ...(table === 'deals' && { promo_code: 'SAVE20' }) });
    assert.equal(response.status, 200);
    const row = inserted();
    assert.equal(row.reward_type, 'signup_bonus');
    assert.equal(row.reward_amount, '300');
    assert.equal(row.reward_unit, 'USD');
    assert.equal(row.main_condition, 'after $500 spending within 90 days');
    assert.equal(row.audience, 'new_customers');
    assert.equal(row.eligible_regions, 'US,CA');
    assert.equal(row.payment_methods, 'card,paypal');
    assert.equal(row.reward_delivery, 'bank_deposit');
    if (table === 'deals') assert.equal(row.promo_code, 'SAVE20');
    else assert.ok(!('promo_code' in row));
  });

  test(`${route}: a create with a bad value is 400 and writes nothing`, async () => {
    withColumns = { reward: true, item: true };
    for (const bad of [{ reward_type: 'free_money' }, { payment_methods: 'card,<script>' }, { main_condition: '<b>x</b>' }, { eligible_regions: 'USA' }]) {
      queries = [];
      const response = await post(route, 'admin', bad);
      assert.equal(response.status, 400, JSON.stringify(bad));
      assert.equal(typeof (await response.json()).error, 'string');
      assert.ok(!queries.some((q) => q.sql.startsWith('INSERT')));
    }
  });

  test(`${route}: an editor can fill every new field, and the item still waits unpublished`, async () => {
    withColumns = { reward: true, item: true };
    const response = await post(route, 'editor', { ...REWARD, is_active: 'true', is_boosted: 'true' });
    assert.equal(response.status, 200);
    const row = inserted();
    assert.equal(row.reward_type, 'signup_bonus');
    assert.equal(row.payment_methods, 'card,paypal');
    assert.equal(row.is_active, 0);
    assert.equal(row.is_boosted, 0);
    assert.equal(row.review_status, 'pending');
    assert.equal(row.created_by, 7);
  });

  test(`${route}/edit: an update stores the fields, empty ones become NULL, bad ones are 400`, async () => {
    withColumns = { reward: true, item: true };
    const response = await put(`${route}/edit`, 'admin', { title: 'New title', reward_type: 'cashback', reward_amount: '', payment_methods: '' });
    assert.equal(response.status, 200, await response.clone().text());
    const set = updated();
    assert.equal(set.reward_type, 'cashback');
    assert.equal(set.reward_amount, null);
    assert.equal(set.payment_methods, null);

    queries = [];
    assert.equal((await put(`${route}/edit`, 'admin', { reward_unit: 'XYZ' })).status, 400);
    assert.ok(!queries.some((q) => q.sql.startsWith('UPDATE')));

    withColumns = { reward: false, item: true };
    queries = [];
    assert.equal((await put(`${route}/edit`, 'admin', { title: 'x', reward_type: 'cashback' })).status, 200);
    assert.ok(!('reward_type' in updated()));
  });
}

test('the old fields are still saved next to the new ones', async () => {
  withColumns = { reward: true, item: true };
  await post('offers', 'admin', { ...REWARD, payout_amount: '$5 to $10', pay_name: 'Payout', withdraw_method: 'PayPal', country: 'US,CA', requirements: 'Be new' });
  const row = inserted();
  assert.equal(row.payout_amount, '$5 to $10');
  assert.equal(row.pay_name, 'Payout');
  assert.equal(row.withdraw_method, 'PayPal');
  assert.equal(row.country, 'US,CA');
  assert.equal(row.requirements, 'Be new');
});
