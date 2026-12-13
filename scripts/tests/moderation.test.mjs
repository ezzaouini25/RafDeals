// Run: node --test scripts/tests/moderation.test.mjs
//
// Blog comments wait for approval; payment proof images are deleted by address and the
// address never reaches a log. The database and file storage are fakes.

import assert from 'node:assert/strict';
import path from 'node:path';
import test, { afterEach, beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';
import { fakeGuard } from './fake-guard.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const React = nodeRequire('react');
const { renderToStaticMarkup } = nodeRequire('react-dom/server');
const { NextRequest } = nodeRequire('next/server');
globalThis.React = React;

process.env.BLOB_STORE_HOST = 'abc.public.blob.vercel-storage.com';
const ADDRESS = 'https://abc.public.blob.vercel-storage.com/uploads/testimonials/private-proof.webp';

let queries;
let deleted;
let storageFails;
let stored;
let ip = '203.0.113.1';
let logged = [];
const real = { log: console.log, warn: console.warn, error: console.error };
beforeEach(() => {
  queries = [];
  deleted = [];
  storageFails = false;
  stored = ADDRESS;
  logged = [];
  console.log = console.warn = console.error = (...args) => logged.push(args.map(String).join(' '));
});
afterEach(() => Object.assign(console, real));

const pool = {
  execute: async (sql, params = []) => {
    queries.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
    if (sql.includes('information_schema')) return [[]];
    if (/SELECT id FROM articles/.test(sql)) return [[{ id: 4 }]];
    if (/SELECT image_path/.test(sql)) return [[{ image_path: stored }]];
    if (/SELECT type/.test(sql)) return [[{ type: 'testimonial' }]];
    return [{ affectedRows: 1, insertId: 1 }];
  },
};
const fakes = {
  'next/cache': { revalidatePath() {}, revalidateTag() {} },
  'next/headers': { headers: async () => new Headers({ 'cf-connecting-ip': ip }) },
  '@/lib/db': { __esModule: true, default: pool },
  '@/lib/queries': { checkBlockStatus: async () => ({ blocked: false }) },
  '@/lib/admin-guard': fakeGuard('admin', { rolesActive: true }),
  '@vercel/blob': {
    del: async (address) => {
      if (storageFails) throw new Error(`blob ${address} is unreachable`);
      deleted.push(address);
    },
  },
};

const comment = (action, text = 'A useful guide, thank you.') =>
  action.submitComment('a-post', 'Sam', text, 'sam@example.invalid', 'device');

test('a new comment is saved as not approved, three per visitor in ten minutes', async () => {
  const action = loadTs('app/actions/comment.ts', fakes);
  for (let i = 0; i < 3; i++) assert.equal((await comment(action)).success, true);
  const insert = queries.find((q) => q.sql.startsWith('INSERT INTO comments_testimonials'));
  assert.match(insert.sql, /'comment', \?, \?, \?, \?, \?, 0\)$/);

  queries.length = 0;
  const fourth = await comment(action);
  assert.equal(fourth.success, false);
  assert.deepEqual(queries, []);
  ip = '203.0.113.2';
  assert.equal((await comment(action)).success, true, 'another visitor is not held back');
});

test('comment text is written as plain text: no link, no markup', () => {
  const Section = loadTs('app/blog/[slug]/CommentsSection.tsx', {
    '@/app/actions/comment': {},
    '@/lib/use-browser': { useDeviceFingerprint: () => '' },
  }).default;
  const html = renderToStaticMarkup(
    React.createElement(Section, {
      articleSlug: 'a-post',
      initialComments: [{ id: 1, author_name: 'Sam', content: '<a href="https://spam.invalid">win</a> https://spam.invalid', created_at: '2026-12-01' }],
    }),
  );
  assert.match(html, /&lt;a href=/);
  assert.doesNotMatch(html, /<a [^>]*spam\.invalid/);
});

const send = (route, method, body) =>
  loadTs(`app/api/admin/${route}/route.ts`, fakes)[method](
    new NextRequest(`http://localhost/api/admin/${route}`, { method, body: JSON.stringify(body) }),
  );
const noAddressLogged = () => assert.doesNotMatch(logged.join('\n'), /private-proof|blob\.vercel-storage/);

test('"Delete proof image" removes the file and clears the stored address', async () => {
  assert.equal((await send('testimonials/proof', 'DELETE', { id: 3 })).status, 200);
  assert.deepEqual(deleted, [ADDRESS]);
  assert.ok(queries.some((q) => q.sql === 'UPDATE comments_testimonials SET image_path = NULL WHERE id = ?'));
  noAddressLogged();
});

test('when the file cannot be removed, the address stays', async () => {
  storageFails = true;
  assert.equal((await send('testimonials/proof', 'DELETE', { id: 3 })).status, 502);
  assert.ok(!queries.some((q) => q.sql.startsWith('UPDATE')));
  noAddressLogged();
});

test('only files of the site storage are deleted', async () => {
  const { proofAddress } = loadTs('lib/proof-image.ts', fakes);
  assert.equal(proofAddress(ADDRESS), ADDRESS);
  assert.equal(proofAddress('/uploads/testimonials/a.webp'), 'https://abc.public.blob.vercel-storage.com/uploads/testimonials/a.webp');
  for (const other of ['https://elsewhere.invalid/a.webp', 'http://abc.public.blob.vercel-storage.com/a', 'https://blob.vercel-storage.com.evil.invalid/a']) {
    assert.equal(proofAddress(other), null, other);
  }
});

test('every way of deleting a testimonial deletes its proof file, by the stored address', async () => {
  for (const [route, method, body] of [
    ['testimonials', 'DELETE', { id: 3 }],
    ['members/action', 'POST', { id: 3, action: 'delete' }],
    ['notifications/action', 'POST', { id: 3, action: 'delete', type: 'testimonial' }],
  ]) {
    deleted = [];
    assert.equal((await send(route, method, body)).status, 200, route);
    assert.deepEqual(deleted, [ADDRESS], route);
  }
  noAddressLogged();
});

test('the upload action writes no image address to the log', () => {
  const source = nodeRequire('node:fs').readFileSync(path.join(root, 'app', 'actions', 'testimonial.ts'), 'utf8');
  assert.doesNotMatch(source, /console\.\w+\([^)]*(image\.url|imagePath|image\.path)/);
});
