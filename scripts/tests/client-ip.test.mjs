// Run: node --test scripts/tests/client-ip.test.mjs
//
// One way to read the visitor's address (SEC-13). The database is a fake.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { beforeEach } from 'node:test';
import { loadTs, root } from './load-ts.mjs';

const CF = '203.0.113.9';
const REAL = '203.0.113.10';
const PROXY = '198.51.100.1';

let sent = {};
let seen = [];
const fakes = {
  'next/headers': { headers: async () => new Headers(sent) },
  'next/cache': { revalidatePath: () => {}, revalidateTag: () => {} },
  '@vercel/blob': { put: async () => ({ url: '' }), del: async () => {} },
  '@/lib/db': {
    __esModule: true,
    default: {
      execute: async (sql, params = []) => {
        seen.push(...params);
        if (sql.includes('SELECT id FROM articles')) return [[{ id: 1 }]];
        return [[]];
      },
    },
  },
  '@/lib/queries': {
    checkBlockStatus: async (ip) => {
      seen.push(ip);
      return { blocked: false };
    },
  },
};

beforeEach(() => {
  sent = { 'cf-connecting-ip': CF, 'x-real-ip': REAL, 'x-forwarded-for': `${PROXY}, ${REAL}` };
  seen = [];
});

test('the order is cf-connecting-ip, x-real-ip, first x-forwarded-for, unknown', () => {
  const { clientIp } = loadTs('lib/client-ip.ts');
  const ip = (headers) => clientIp(new Headers(headers));
  assert.equal(ip(sent), CF);
  assert.equal(ip({ 'x-real-ip': REAL, 'x-forwarded-for': PROXY }), REAL);
  assert.equal(ip({ 'x-forwarded-for': ` ${PROXY} , ${REAL}` }), PROXY);
  assert.equal(ip({ 'cf-connecting-ip': '2001:db8::1' }), '2001:db8::1');
  assert.equal(ip({}), 'unknown');
  assert.equal(ip({ 'x-forwarded-for': ' , ' }), 'unknown');
});

test('a header that does not hold an address is skipped', () => {
  const { clientIp } = loadTs('lib/client-ip.ts');
  assert.equal(clientIp(new Headers({ 'cf-connecting-ip': 'x'.repeat(500), 'x-real-ip': REAL })), REAL);
  assert.equal(clientIp(new Headers({ 'x-forwarded-for': '<script>' })), 'unknown');
});

const form = (fields) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
};
const PERSON = { author_name: 'Name', author_email: 'a@example.invalid', content: 'A long enough text', device_fingerprint: 'd' };

const ACTIONS = {
  'app/actions/comment.ts': {
    checkUserBlocked: (f) => f('d'),
    submitComment: (f) => f('slug', 'Name', 'A long enough text', 'a@example.invalid', 'd'),
  },
  'app/actions/review.ts': {
    checkUserBlocked: (f) => f('d'),
    submitReview: (f) => f(form({ ...PERSON, offerId: '1', rating: '5' })),
  },
  'app/actions/subscription.ts': {
    checkSubscriptionBlock: (f) => f('d'),
    subscribeNewsletter: (f) => f('a@example.invalid', 'd'),
  },
  'app/actions/testimonial.ts': {
    checkUserBlocked: (f) => f('d'),
    submitTestimonial: (f) =>
      f(form({ name: 'Name', gender: 'x', occupation: 'x', message: 'x', payoutAmount: '1', payoutType: 'x', rating: '5' })),
  },
  'app/contact/actions.ts': {
    checkUserBlocked: (f) => f('d'),
    submitContactForm: (f) =>
      f(null, form({ name: 'Name', email: 'a@example.invalid', subject: 'A subject', message: 'A long enough message' })),
  },
};

for (const [file, calls] of Object.entries(ACTIONS)) {
  test(`${file} records and limits the visitor's address`, async () => {
    const actions = loadTs(file, fakes);
    for (const [name, call] of Object.entries(calls)) {
      seen = [];
      await call(actions[name]);
      assert.ok(seen.includes(CF), `${name} did not use ${CF}`);
      assert.ok(!seen.includes(PROXY), name);
    }
  });
}

test('only the helper reads the address headers', () => {
  const found = [];
  const walk = (folder) => {
    for (const entry of fs.readdirSync(path.join(root, folder), { withFileTypes: true })) {
      const file = `${folder}/${entry.name}`;
      if (entry.isDirectory()) walk(file);
      else if (/\.tsx?$/.test(file) && /x-forwarded-for|x-real-ip|cf-connecting-ip/.test(fs.readFileSync(path.join(root, file), 'utf8'))) {
        found.push(file);
      }
    }
  };
  ['app', 'lib', 'components'].forEach(walk);
  assert.deepEqual(found, ['lib/client-ip.ts']);
});
