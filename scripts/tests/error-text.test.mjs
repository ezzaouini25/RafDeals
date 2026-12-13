// Run: node --test scripts/tests/error-text.test.mjs
//
// No screen shows technical error text (SQL, stack, file paths). The server sends a short
// fixed message and logs only the kind of the error; the browser shows an error text only
// if it reads like a sentence. The database is a fake that fails with a nasty message.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { afterEach, beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';
import { fakeGuard } from './fake-guard.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const { NextRequest } = nodeRequire('next/server');

const NASTY =
  "You have an error in your SQL syntax near 'FROM users' at C:\\Users\\Admin\\app\\lib\\db.ts:42 (ER_PARSE_ERROR, host db-secret.example.invalid)";

let logged = [];
const real = { log: console.log, warn: console.warn, error: console.error };
beforeEach(() => {
  logged = [];
  console.log = console.warn = console.error = (...args) => logged.push(args.map(String).join(' '));
});
afterEach(() => Object.assign(console, real));

const fail = async () => {
  throw Object.assign(new Error(NASTY), { code: 'ER_PARSE_ERROR', sqlMessage: NASTY });
};
const pool = { execute: fail, query: fail };
const fakes = {
  'next/cache': { revalidatePath() {}, revalidateTag() {} },
  'next/headers': { headers: async () => new Headers({ 'cf-connecting-ip': '203.0.113.1' }) },
  '@/lib/db': { __esModule: true, default: pool },
  '@/lib/queries': { checkBlockStatus: fail },
  '@/lib/admin-guard': fakeGuard('owner', { rolesActive: true }),
  '@/lib/audit': { audit: async () => {}, editAction: () => 'edited' },
  '@vercel/blob': { del: fail, put: fail },
  '@/lib/revalidate': new Proxy({}, { get: () => () => {} }),
};

const clean = (value) => {
  const text = JSON.stringify(value);
  assert.doesNotMatch(text, /SQL|ER_|db-secret|C:\\|db\.ts|syntax|sqlMessage/i, `technical text in ${text}`);
  assert.doesNotMatch(text, /Forbidden/, 'the route was refused, so its error path never ran');
  return text;
};
const noDetailLogged = () => assert.doesNotMatch(logged.join('\n'), /SQL syntax|db-secret|C:\\Users|db\.ts:42/i);

test('public forms answer a failure with a short generic message and log only its kind', async () => {
  const form = (entries) => Object.assign(new FormData(), {}, ...[]) && entries.reduce((f, [k, v]) => (f.append(k, v), f), new FormData());
  const comment = loadTs('app/actions/comment.ts', fakes);
  const review = loadTs('app/actions/review.ts', fakes);
  const subscription = loadTs('app/actions/subscription.ts', fakes);
  const testimonial = loadTs('app/actions/testimonial.ts', fakes);

  const results = [
    await comment.submitComment('a-post', 'Sam', 'A kind and long enough comment', 'sam@example.invalid', 'device'),
    await review.submitReview(
      form([['offerId', '3'], ['author_name', 'Sam'], ['author_email', 'sam@example.invalid'], ['content', 'Good and long enough review'], ['rating', '5'], ['device_fingerprint', 'device']]),
    ),
    await subscription.subscribeNewsletter('sam@example.invalid', 'device'),
    await testimonial.submitTestimonial(
      form([['name', 'Sam'], ['gender', 'male'], ['occupation', 'Dev'], ['rating', '5'], ['message', 'Works well and paid on time'], ['payoutAmount', '10'], ['payoutType', 'PayPal'], ['device_fingerprint', 'device']]),
    ),
  ];
  for (const result of results) {
    assert.equal(result.success, false);
    assert.equal(typeof result.error, 'string');
    assert.ok(result.error.length < 100, result.error);
    clean(result);
  }
  noDetailLogged();
  assert.match(logged.join('\n'), /ER_PARSE_ERROR/, 'the kind of the error is logged');
});

test('admin routes answer a failure with a short generic message and log only its kind', async () => {
  const ads = loadTs('app/api/admin/ads/route.ts', {
    ...fakes,
    '@/lib/admin-db': { dbGetAds: fail, dbCreateAd: fail, dbUpdateAd: fail, dbDeleteAd: fail },
  });
  const reviews = loadTs('app/api/admin/reviews/route.ts', {
    ...fakes,
    '@/lib/admin-db': { dbGetCommentsTestimonials: fail, dbUpdateCommentStatus: fail, dbEditCommentTestimonial: fail },
  });
  const request = (method, body, url = 'http://localhost/api/admin/x?id=4') =>
    new NextRequest(url, { method, ...(body && { body: JSON.stringify(body) }) });

  const answers = [
    await ads.POST(request('POST', { name: 'x' })),
    await ads.PUT(request('PUT', { id: 4, name: 'x' })),
    await ads.DELETE(request('DELETE')),
    await reviews.GET(),
    await reviews.PUT(request('PUT', { id: 4, is_approved: true })),
  ];
  for (const [i, answer] of answers.entries()) {
    assert.ok(answer.status >= 400, `status ${answer.status}`);
    const body = await answer.json().catch((e) => ({ error: `answer ${i}: ${e.message}` }));
    assert.equal(typeof body.error, 'string');
    assert.ok(body.error.length < 60, body.error);
    clean(body);
  }
  noDetailLogged();
});

test('the counters page, header scripts, offer edit and image delete never send the database message', async () => {
  const answers = [];
  const counters = loadTs('app/api/admin/counters/route.ts', fakes);
  answers.push(await counters.PUT(new NextRequest('http://localhost/api/admin/counters', { method: 'PUT', body: JSON.stringify({ id: 1, label: 'x', value: 5 }) })));
  const scripts = loadTs('app/api/admin/header-scripts/route.ts', fakes);
  answers.push(
    await scripts.POST(
      new NextRequest('http://localhost/api/admin/header-scripts', {
        method: 'POST',
        body: JSON.stringify({ name: 'x', script_code: '<script>1</script>', position: 'head' }),
      }),
    ),
  );
  const offerEdit = loadTs('app/api/admin/offers/edit/route.ts', fakes);
  answers.push(await offerEdit.PUT(new NextRequest('http://localhost/api/admin/offers/edit', { method: 'PUT', body: JSON.stringify({ id: 3, title: 'x' }) })));
  const media = loadTs('app/api/admin/media/delete/route.ts', {
    ...fakes,
  });
  process.env.BLOB_STORE_HOST = 'abc.public.blob.vercel-storage.com';
  answers.push(
    await media.DELETE(new NextRequest('http://localhost/api/admin/media/delete?url=%2Fuploads%2Fa.webp', { method: 'DELETE' })),
  );
  for (const [i, answer] of answers.entries()) {
    assert.ok(answer.status >= 400, `answer ${i} has status ${answer.status}`);
    clean(await answer.json());
  }
  noDetailLogged();
});

test('the public advertisement route does not send the error text', async () => {
  const route = loadTs('app/api/public/advertisements/route.ts', fakes);
  const answer = await route.GET(new NextRequest('http://localhost/api/public/advertisements?size=banner'));
  assert.equal(answer.status, 500);
  clean(await answer.json());
});

test('safeMessage shows a sentence for a person and hides everything technical', () => {
  const { safeMessage, errorKind } = loadTs('lib/safe-error.ts');
  const f = 'Something went wrong.';
  assert.equal(safeMessage(new Error('Slug already exists'), f), 'Slug already exists');
  assert.equal(safeMessage('Title is required', f), 'Title is required');
  for (const bad of [
    new TypeError('Failed to fetch'),
    new SyntaxError('Unexpected token < in JSON at position 0'),
    new Error("Unexpected token '<', \"<!DOCTYPE \"... is not valid JSON"),
    new Error(NASTY),
    new Error('ER_DUP_ENTRY: Duplicate entry'),
    new Error('connect ECONNREFUSED 127.0.0.1:3306'),
    new Error('Cannot read properties of undefined (reading "id")'),
    new Error('at Object.<anonymous> (/var/task/app/x.js:10:5)'),
    new Error('ENOENT: no such file C:\\Users\\Admin\\secret.txt'),
    new Error('x'.repeat(300)),
    new Error('line one\nline two'),
    Object.assign(new Error('Plain words'), { code: 'ER_X' }),
    { message: 42 },
    null,
    undefined,
    '',
  ]) {
    assert.equal(safeMessage(bad, f), f, String(bad?.message ?? bad));
  }
  assert.equal(errorKind(Object.assign(new Error(NASTY), { code: 'ER_PARSE_ERROR' })), 'ER_PARSE_ERROR');
  assert.equal(errorKind(new RangeError(NASTY)), 'RangeError');
  assert.equal(errorKind(null), 'UnknownError');
});

// ---- the code is scanned, so a new route or page cannot bring the problem back ----

function sourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(rel));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(rel);
  }
  return out;
}
const lines = (file) => fs.readFileSync(path.join(root, file), 'utf8').split(/\r?\n/);

test('no server code puts error text, a stack or String(error) into a response', () => {
  const found = [];
  for (const file of [...sourceFiles('app/api'), ...sourceFiles('app/actions'), 'app/contact/actions.ts']) {
    lines(file).forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '');
      if (
        /\b(error|detail|details|message|reason)\s*:\s*[^,]*\b(err|error|e)\b\??\.(message|sqlMessage|stack|toString)/.test(code) ||
        /\b(error|detail|details|message|reason)\s*:\s*String\(\s*(err|error|e)\s*\)/.test(code) ||
        /\b(sqlMessage|\.stack)\b/.test(code.replace(/console\.\w+\([^)]*\)/, ''))
      )
        found.push(`${file}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(found, []);
});

test('no admin screen or public form shows a raw error message', () => {
  const found = [];
  const dirs = ['app', 'components'];
  for (const file of dirs.flatMap(sourceFiles)) {
    if (file.startsWith(path.join('app', 'api')) || file.startsWith(path.join('app', 'actions'))) continue;
    if (!/\.tsx$/.test(file)) continue;
    lines(file).forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '');
      if (/\b(err|error)\??\.message\b/.test(code) && !/safeMessage\(/.test(code))
        found.push(`${file}:${i + 1}: ${line.trim()}`);
    });
  }
  // The contact form shows the messages of its own field checks, which are fixed sentences
  assert.deepEqual(found.filter((entry) => !entry.startsWith(path.join('app', 'contact'))), []);
});
