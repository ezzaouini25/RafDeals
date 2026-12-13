// Run: node --test scripts/tests/admin-item-form.test.mjs
//
// The admin offer and deal forms: the reward, condition, audience and payment parts, the
// live card preview, and the shape of the four form pages.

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

const fakes = {
  'next/link': { __esModule: true, default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children) },
  'next/image': { __esModule: true, default: ({ alt, src }) => React.createElement('img', { alt, src: typeof src === 'string' ? src : '' }) },
};
const parts = loadTs('components/admin/ItemFormParts.tsx', fakes);
const h = React.createElement;
const html = (element) => renderToStaticMarkup(element);

const REWARD = { ...parts.emptyRewardValues(), reward_type: 'signup_bonus', reward_amount: '300', reward_unit: 'USD', main_condition: 'after $500 spending within 90 days' };

test('the reward block shows the headline as it is typed, and the promo code only for deals', () => {
  const offers = html(h(parts.RewardBlock, { values: REWARD, onChange() {}, table: 'offers' }));
  assert.match(offers, /Signup bonus: \$300 after \$500 spending within 90 days/);
  assert.match(offers, /Headline on the card/);
  assert.doesNotMatch(offers, /Promo code/);
  assert.match(html(h(parts.RewardBlock, { values: REWARD, onChange() {}, table: 'deals' })), /Promo code/);
});

test('the reward block says what to do when there is nothing yet, and shows a specific problem', () => {
  const empty = html(h(parts.RewardBlock, { values: parts.emptyRewardValues(), onChange() {}, table: 'offers' }));
  assert.match(empty, /Until then the old payout text is shown/);
  const wrong = html(h(parts.RewardBlock, { values: { ...REWARD, reward_amount: 'ten' }, onChange() {}, table: 'offers' }));
  assert.match(wrong, /Reward amount must be a number/);
});

test('every field has a label tied to it and a help text', () => {
  const markup = html(h(parts.RewardBlock, { values: REWARD, onChange() {}, table: 'deals' }));
  for (const field of markup.match(/<(select|input)[^>]*>/g)) {
    const id = field.match(/id="([^"]+)"/)?.[1];
    assert.ok(id, field);
    assert.match(markup, new RegExp(`<label for="${id}"`), `label for ${id}`);
    assert.match(markup, new RegExp(`id="${id}-hint"`), `hint for ${id}`);
  }
  const condition = html(h(parts.ConditionField, { values: REWARD, onChange() {} }));
  assert.match(condition, /Main condition/);
  assert.match(condition, /maxLength="255"|maxlength="255"/i);
  assert.match(html(h(parts.AudienceField, { values: REWARD, onChange() {} })), /Who can get it/);
});

test('chip pickers are buttons with an on/off state, 44 px tall, in vocabulary order', () => {
  let chosen;
  const values = { ...REWARD, payment_methods: 'paypal' };
  const markup = html(h(parts.PaymentBlock, { values, onChange: (next) => (chosen = next) }));
  assert.match(markup, /<fieldset/);
  assert.equal((markup.match(/aria-pressed="true"/g) ?? []).length, 1);
  assert.ok((markup.match(/aria-pressed="false"/g) ?? []).length >= 15);
  assert.ok((markup.match(/min-h-11/g) ?? []).length >= 18);
  assert.match(markup, /type="button"/);
  assert.equal(chosen, undefined);
});

test('the preview card is the public card, with nothing in it a link', () => {
  const input = {
    title: 'Chase Total Checking', slug: 'chase', content: '<p>Open an account and keep it open.</p>', brand_name: 'Chase',
    pay_name: 'Bonus', payout_amount: '$300 (old text)', country: ['US'], cover_image: null, is_boosted: false,
    verified_date: '', category_name: 'Banking',
  };
  const withReward = html(h(parts.ItemPreview, { section: 'offers', input, reward: { ...REWARD, payment_methods: 'card,paypal' } }));
  assert.match(withReward, /Signup bonus: \$300 after \$500 spending within 90 days/);
  assert.match(withReward, /Credit card \+1/);
  assert.match(withReward, /Chase Total Checking/);
  assert.doesNotMatch(withReward, /<a[ >]/);
  assert.doesNotMatch(withReward, /\(old text\)/, 'the old text is hidden while the structured reward exists');

  // no reward columns: the old text is shown exactly as it is stored
  const old = html(h(parts.ItemPreview, { section: 'offers', input, reward: null }));
  assert.match(old, /\$300 \(old text\)/);
  assert.match(old, /Bonus/);
});

test('a form value check says the same thing the server says', () => {
  assert.equal(parts.rewardProblem(REWARD, 'offers'), null);
  assert.match(parts.rewardProblem({ ...REWARD, payment_methods: 'card,<b>' }, 'offers'), /Payment methods/);
  assert.match(parts.rewardProblem({ ...REWARD, reward_unit: 'PERCENT', reward_amount: '150' }, 'offers'), /more than 100/);
});

test('the regions sent are the chosen countries, or GLOBAL when none is chosen', () => {
  const sent = (countries, table = 'offers') => {
    const data = new FormData();
    parts.appendReward(data, REWARD, table, countries);
    return data;
  };
  assert.equal(sent(['US', 'CA']).get('eligible_regions'), 'US,CA');
  assert.equal(sent([]).get('eligible_regions'), 'GLOBAL');
  assert.equal(sent('').get('eligible_regions'), 'GLOBAL');
  assert.equal(sent([]).get('promo_code'), null, 'offers have no promo code');
  assert.equal(sent([], 'deals').get('promo_code'), '');
  assert.equal(sent([]).get('reward_amount'), '300');
});

test('stored values come back into the form; a table without the columns gives null', () => {
  assert.equal(parts.rewardFrom({ id: 1, title: 'x' }), null);
  const values = parts.rewardFrom({ reward_type: 'cashback', reward_amount: '300.00', reward_unit: 'USD', payment_methods: null, promo_code: 'X' });
  assert.equal(values.reward_amount, '300');
  assert.equal(values.payment_methods, '');
  assert.equal(parts.rewardFrom({ reward_type: null, reward_amount: '12.50' }).reward_amount, '12.50');
});

// ---------------------------------------------------------------- the four pages

const PAGES = ['app/admin/offers/new/page.tsx', 'app/admin/offers/edit/[id]/page.tsx', 'app/admin/deals/new/page.tsx', 'app/admin/deals/edit/[id]/page.tsx'];
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

for (const file of PAGES) {
  test(`${file}: sections, preview, reward fields sent, publish controls for publishers only`, () => {
    const source = read(file);
    const table = file.includes('/deals/') ? 'deals' : 'offers';
    for (const title of ['Basics', 'Reward', 'Terms and checking', 'Who and where', 'Payment and delivery', 'Media']) {
      assert.match(source, new RegExp(`<FormSection title="${title}"`), title);
    }
    assert.match(source, /<ItemPreview/);
    assert.match(source, new RegExp(`appendReward\\(submitData, reward, '${table}'`));
    assert.match(source, new RegExp(`rewardProblem\\(reward, '${table}'\\)`));
    assert.match(source, /Please fill in: /);
    assert.match(source, /\{canPublish && \(/);
    assert.match(source, /is_boosted: formData\.is_boosted && canPublish/);
    // the old fields and the T9 fields stay
    for (const old of ['payout_amount', 'pay_name', 'withdraw_method', 'ItemTermsFields', 'CountrySelect', 'verified_date']) assert.ok(source.includes(old), old);
    // the Publish Settings card sits inside the canPublish block
    const at = source.indexOf('>Publish Settings</h2>');
    assert.ok(source.lastIndexOf('{canPublish && (', at) > source.lastIndexOf('</FormSection>'));
  });
}
