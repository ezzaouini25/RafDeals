// Run: node --test scripts/tests/admin-pages.test.mjs
//
// Admin pages need a session before they are sent (SEC-15).

import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

const { NextRequest } = createRequire(path.join(root, 'package.json'))('next/server');

process.env.SESSION_SECRET = 'admin-pages-test-secret';
const { middleware } = loadTs('middleware.ts');
const { createSessionToken } = loadTs('lib/admin-auth.ts', { 'next/headers': {} });

const visit = (pathname, token) =>
  middleware(
    new NextRequest(`https://rafdeals.com${pathname}`, {
      headers: { host: 'rafdeals.com', ...(token ? { cookie: `admin_session=${token}` } : {}) },
    }),
  );

const PAGES = ['/admin', '/admin/', '/admin/users', '/admin/deals/edit/3', '/admin/suspend', '/%61dmin/users', '/admin/login-x'];

function assertRedirect(response, name) {
  assert.equal(response.status, 307, name);
  assert.equal(response.headers.get('location'), 'https://rafdeals.com/admin/login', name);
}

test('without a cookie, every admin page goes to the login page', async () => {
  for (const page of PAGES) assertRedirect(await visit(page), page);
  assertRedirect(await visit('/admin?tab=1'), 'with a query');
});

test('a forged or old cookie is redirected too', async () => {
  const good = createSessionToken({ id: 1, role: 'admin' });
  for (const token of [`${good.slice(0, -4)}AAAA`, '0123456789abcdef:0123456789abcdef', 'yes']) {
    assertRedirect(await visit('/admin/users', token), token);
  }
});

test('a valid session passes, for an admin and an editor', async () => {
  for (const role of ['admin', 'editor']) {
    const token = createSessionToken({ id: 1, role });
    for (const page of ['/admin', '/admin/articles/new']) {
      const response = await visit(page, token);
      assert.equal(response.status, 200, `${role} ${page}`);
      assert.equal(response.headers.get('location'), null);
      assert.ok(response.headers.get('content-security-policy'));
    }
  }
});

test('the login page and public pages stay open', async () => {
  for (const page of ['/admin/login', '/admin/login/', '/', '/blog', '/administrator', '/blog/admin']) {
    const response = await visit(page);
    assert.equal(response.status, 200, page);
    assert.equal(response.headers.get('location'), null, page);
  }
});
