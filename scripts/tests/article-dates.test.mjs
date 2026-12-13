// Run: node --test scripts/tests/article-dates.test.mjs
//
// The dates in the social sharing data (Open Graph) of an article are ISO 8601 with a time
// zone, the same form as the dates in its structured data.

import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './load-ts.mjs';

let article;
const layout = () =>
  loadTs('app/blog/[slug]/layout.tsx', {
    'next/navigation': { notFound() {} },
    '@/lib/queries': { getArticleBySlug: async () => article },
    '@/components/JsonLd': { __esModule: true, default: () => null },
  });

const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\+00:00|Z|[+-]\d\d:\d\d)$/;
const base = { slug: 'a-post', title: 'A post', content: '<p>Some text for the summary of the page.</p>', author_name: 'Sam' };

for (const [name, created, updated] of [
  ['MySQL text', '2026-12-01 09:30:15', '2026-12-05 18:00:00'],
  ['a Date object', new Date('2026-12-01T09:30:15Z'), new Date('2026-12-05T18:00:00Z')],
  ['text with a zone already', '2026-12-01T09:30:15.000Z', '2026-12-05T18:00:00+02:00'],
  ['a date without a time', '2026-12-01', null],
]) {
  test(`published and modified time are ISO 8601 with a zone (${name})`, async () => {
    article = { ...base, created_at: created, updated_at: updated };
    const { openGraph } = await layout().generateMetadata({ params: Promise.resolve({ slug: 'a-post' }) });
    assert.equal(openGraph.type, 'article');
    assert.match(openGraph.publishedTime, ISO);
    assert.match(openGraph.modifiedTime, ISO);
  });
}

test('the times are the stored ones, read as UTC like the structured data', async () => {
  article = { ...base, created_at: '2026-12-01 09:30:15', updated_at: null };
  const { openGraph } = await layout().generateMetadata({ params: Promise.resolve({ slug: 'a-post' }) });
  assert.equal(openGraph.publishedTime, '2026-12-01T09:30:15+00:00');
  assert.equal(openGraph.modifiedTime, '2026-12-01T09:30:15+00:00', 'with no update the creation time is used');
});

test('an article with no usable date sends no time rather than a wrong one', async () => {
  article = { ...base, created_at: 'not a date', updated_at: null };
  const { openGraph } = await layout().generateMetadata({ params: Promise.resolve({ slug: 'a-post' }) });
  assert.equal(openGraph.publishedTime, undefined);
});
