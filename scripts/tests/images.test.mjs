// Uploaded WebP pictures are not sent through /_next/image; everything else still is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';

const require = createRequire(path.join(root, 'package.json'));
const React = require('react');

test('only WebP files under /uploads skip the image optimizer', () => {
  const { skipsOptimizer } = loadTs('lib/images.ts');
  assert.equal(skipsOptimizer('/uploads/offers/a.webp'), true);
  assert.equal(skipsOptimizer('/uploads/offers/old.jpg'), false);
  assert.equal(skipsOptimizer('/img/banner.png'), false);
  assert.equal(skipsOptimizer('/img/background.webp'), false);
  assert.equal(skipsOptimizer('https://images.unsplash.com/photo.webp'), false);
  assert.equal(skipsOptimizer({ src: '/uploads/a.webp' }), false);
});

test('the image component passes that on to next/image', () => {
  const seen = [];
  const SiteImage = loadTs('components/ui/SiteImage.tsx', {
    react: React,
    'next/image': { __esModule: true, default: (props) => props },
  }).default;
  global.React = React;
  for (const src of ['/uploads/blog/a.webp', '/img/banner.png']) {
    seen.push(SiteImage({ src, alt: 'x', width: 1, height: 1 }).props.unoptimized);
  }
  assert.deepEqual(seen, [true, false]);
});

function sources(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return /(^|\/)(admin|api)$/.test(file) ? [] : sources(file);
    return file.endsWith('.tsx') ? [file] : [];
  });
}

test('public pages and components use that component for pictures', () => {
  const direct = [...sources('app'), ...sources('components')].filter(
    (file) => file !== 'components/ui/SiteImage.tsx' && /from 'next\/image'/.test(fs.readFileSync(path.join(root, file), 'utf8')),
  );
  assert.deepEqual(direct, []);
});
