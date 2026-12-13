// Run: node --test scripts/tests/admin-screens.test.mjs
//
// Small things about what an admin screen shows.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { root } from './load-ts.mjs';

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Users page: the "Total" number is dark on the light page and white only in dark mode', () => {
  const source = read('app/admin/users/page.tsx');
  const total = source.match(/Total: <span className="([^"]*)">\{total\}<\/span> users/);
  assert.ok(total, 'the Total line is there');
  const classes = total[1].split(/\s+/);
  assert.ok(!classes.includes('text-white'), 'plain white text is invisible on the light page');
  assert.ok(classes.includes('dark:text-white'));
  assert.ok(classes.some((name) => /^text-(slate|gray|zinc|neutral)-(7|8|9)00$/.test(name)), 'a dark text colour for the light page');
});

// ---- the cookie banner

import { createRequire } from 'node:module';
import { loadTs } from './load-ts.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const React = nodeRequire('react');
const { renderToStaticMarkup } = nodeRequire('react-dom/server');
globalThis.React = React;

let pathname = '/';
const overlays = () =>
  renderToStaticMarkup(
    React.createElement(
      loadTs('components/DeferredOverlays.tsx', {
        // The real component loads each part later; here every part is a marker with its own name
        'next/dynamic': (loader) => {
          const name = /CookieConsent/.test(String(loader)) ? 'cookie-banner' : 'popup-ad';
          return () => React.createElement('div', { id: name });
        },
        'next/navigation': { usePathname: () => pathname },
      }).default,
    ),
  );

test('the cookie banner is not placed on the admin pages, and is placed on every other page', () => {
  for (const page of ['/admin', '/admin/', '/admin/users', '/admin/offers/edit/3', '/admin/login']) {
    pathname = page;
    assert.doesNotMatch(overlays(), /cookie-banner/, page);
  }
  for (const page of ['/', '/offers', '/blog/a-post', '/contact', '/administrator', '/adminx/offers', '/offers/admin']) {
    pathname = page;
    assert.match(overlays(), /cookie-banner/, page);
  }
});

test('the popup advertisement is not placed on any admin screen, and is placed on the public pages', () => {
  for (const page of ['/admin', '/admin/', '/admin/users', '/admin/offers/edit/3', '/admin/login']) {
    pathname = page;
    assert.doesNotMatch(overlays(), /popup-ad/, page);
  }
  for (const page of ['/', '/offers', '/blog/a-post', '/administrator', '/offers/admin']) {
    pathname = page;
    assert.match(overlays(), /popup-ad/, page);
  }
});

test('every admin list shows its "Total" number dark on the light page and white in dark mode', () => {
  const pages = ['advertisements', 'articles', 'authors', 'categories', 'contacts', 'deals', 'header-scripts', 'legal-pages', 'members', 'offers', 'sponsors', 'subscriptions', 'suspend', 'users'];
  for (const name of pages) {
    const source = read(`app/admin/${name}/page.tsx`);
    const total = source.match(/Total: <span className="([^"]*)">/);
    assert.ok(total, `${name}: the Total line is there`);
    const classes = total[1].split(/\s+/);
    assert.ok(!classes.includes('text-white'), `${name}: plain white is invisible on the light page`);
    assert.ok(classes.includes('dark:text-white'), `${name}: white in dark mode`);
    assert.ok(classes.some((c) => /^text-(slate|gray|zinc|neutral)-(7|8|9)00$/.test(c)), `${name}: dark text on the light page`);
  }
});
