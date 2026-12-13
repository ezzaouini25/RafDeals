// The footer and /legal link to all six legal pages, and "Last updated" needs a real date.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadTs, root } from './load-ts.mjs';

globalThis.React = React;

const SLUGS = ['about-rafdeals', 'affiliate-disclosure', 'privacy-policy', 'cookie-policy', 'terms-of-service', 'financial-disclaimer'];
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const plain = (tag) => ({ __esModule: true, default: ({ children, href }) => React.createElement(tag, href ? { href } : null, children) });

function footer(legalPages) {
  const Footer = loadTs('components/layout/Footer.tsx', {
    'next/link': plain('a'),
    '@/components/ui/SiteImage': { __esModule: true, default: () => null },
    '@/components/ui/NewsletterSubscribe': { __esModule: true, default: () => null },
  }).default;
  const html = renderToStaticMarkup(React.createElement(Footer, { legalPages }));
  return [...html.matchAll(/href="\/legal\/([^"]+)"/g)].map((m) => m[1]);
}

test('the footer links to all six pages, whatever the database brings', () => {
  assert.deepEqual(footer([]), SLUGS);
  const some = footer([{ slug: 'privacy-policy', title: 'Privacy' }, { slug: 'dmca', title: 'DMCA' }]);
  assert.deepEqual([...some].sort(), [...SLUGS, 'dmca'].sort());
});

test('the /legal index lists the same six', () => {
  const { LEGAL_PAGES } = loadTs('lib/legal-pages.ts');
  assert.deepEqual([...LEGAL_PAGES.map((p) => p.slug)], SLUGS);
  assert.match(read('app/legal/page.tsx'), /LEGAL_PAGES\.map/);
});

test('"Last updated" comes from the stored date and is left out without one', () => {
  const page = read('app/legal/[slug]/page.tsx');
  assert.match(page, /new Date\(page\.updated_at \|\| NaN\)/);
  assert.match(page, /\{!Number\.isNaN\(updated\.getTime\(\)\) && \(\s*<span[^>]*>\s*Last updated:/);
});

test('the list of text fixes for the owner holds no private data', () => {
  const doc = read('docs/legal-fixes.md');
  assert.match(doc, /\/lega\/affiliate-disclosure/);
  assert.match(doc, /\[OPERATOR\]/);
  assert.deepEqual([...new Set(doc.match(/[\w.+-]+@[\w-]+\.\w+/g))], ['contact@rafdeals.com']);
});
