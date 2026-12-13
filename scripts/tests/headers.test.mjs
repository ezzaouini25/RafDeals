// Run: node --test scripts/tests/headers.test.mjs
//
// The final security headers of a page (SEC-11), as middleware.ts sends them.

import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

const { NextRequest } = createRequire(path.join(root, 'package.json'))('next/server');
const { middleware } = loadTs('middleware.ts');

const HOSTS = [
  'https://www.googletagmanager.com',
  'https://www.google-analytics.com',
  'https://*.google-analytics.com',
  'https://pagead2.googlesyndication.com',
  'https://*.googlesyndication.com',
  'https://*.doubleclick.net',
  'https://googleads.g.doubleclick.net',
  'https://tpc.googlesyndication.com',
];

afterEach(() => delete process.env.NODE_ENV);

async function headersFor(url, mode = 'production') {
  process.env.NODE_ENV = mode;
  const response = await middleware(new NextRequest(url, { headers: { host: new URL(url).host } }));
  return response.headers;
}

function directives(headers) {
  const parts = headers.get('content-security-policy').split(';').map((part) => part.trim()).filter(Boolean);
  const map = Object.fromEntries(parts.map((part) => [part.split(' ')[0], part.split(' ').slice(1)]));
  assert.equal(Object.keys(map).length, parts.length, 'a directive is written twice');
  return map;
}

test('a production page allows Google Analytics and AdSense, and no eval', async () => {
  const csp = directives(await headersFor('https://rafdeals.com/'));
  for (const name of ['script-src', 'connect-src', 'img-src', 'frame-src']) {
    for (const host of HOSTS) assert.ok(csp[name]?.includes(host), `${host} missing from ${name}`);
    assert.ok(csp[name].includes("'self'"), name);
  }
  assert.ok(csp['script-src'].includes("'unsafe-inline'"));
  assert.ok(!csp['script-src'].includes("'unsafe-eval'"));
  assert.deepEqual(csp['default-src'], ["'self'"]);
  assert.deepEqual(csp['frame-ancestors'], ["'none'"]); // stricter than 'self', as before
  assert.deepEqual(csp['base-uri'], ["'self'"]);
  assert.deepEqual(csp['form-action'], ["'self'"]);
});

test('a production build has no eval on a preview host either', async () => {
  const csp = directives(await headersFor('http://localhost:3000/'));
  assert.ok(!csp['script-src'].includes("'unsafe-eval'"));
  assert.deepEqual(csp['frame-ancestors'], ["'self'"]);
});

test('the development server keeps eval, which Next needs', async () => {
  const csp = directives(await headersFor('http://localhost:3000/', 'development'));
  assert.ok(csp['script-src'].includes("'unsafe-eval'"));
});

test('the other security headers are set', async () => {
  const headers = await headersFor('https://rafdeals.com/blog');
  assert.equal(headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  assert.equal(headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('x-frame-options'), 'DENY');
  assert.match(headers.get('strict-transport-security'), /max-age=\d+/);
});

test('uploaded files keep their sandbox policy', async () => {
  const headers = await headersFor('https://rafdeals.com/uploads/a.svg');
  assert.equal(headers.get('content-security-policy'), "default-src 'none'; sandbox");
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
});

test('Next does not announce itself', () => {
  const config = loadTs('next.config.ts', { '@next/bundle-analyzer': { __esModule: true, default: () => (c) => c } });
  assert.equal(config.default.poweredByHeader, false);
});

test('the contact form checks never try eval, which the policy blocks', () => {
  let probes = 0;
  const realFunction = globalThis.Function;
  const note = (args) => args.length === 1 && args[0] === '' && probes++;
  globalThis.Function = new Proxy(realFunction, {
    apply: (target, self, args) => (note(args), Reflect.apply(target, self, args)),
    construct: (target, args) => (note(args), Reflect.construct(target, args)),
  });
  try {
    const { contactSchema } = loadTs('lib/validators.ts');
    const good = { name: 'Name', email: 'a@example.com', subject: 'A subject', message: 'A message that is long enough' };
    assert.equal(contactSchema.safeParse(good).success, true);
    assert.equal(contactSchema.safeParse({ ...good, email: 'no' }).success, false);
  } finally {
    globalThis.Function = realFunction;
  }
  assert.equal(probes, 0);
});
