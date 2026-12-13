// Run: node --test scripts/tests/thin-categories.test.mjs
//
// Categories with little in them: not indexed, hidden from menus only when empty, and
// their page still opens. The database is a fake.

import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';

globalThis.React = createRequire(path.join(root, 'package.json'))('react');

const CATEGORY = { id: 1, name: 'Cashback', slug: 'cashback', for_offers: 1, for_deals: 1, for_articles: 1 };
const SECTIONS = { offers: 'offers', deals: 'deals', blog: 'articles' };

function layout(section, count) {
  const pool = {
    execute: async (sql) => {
      if (/information_schema/.test(sql)) return [[]];
      if (/^SELECT \* FROM categories/.test(sql.trim())) return [[CATEGORY]];
      assert.match(sql, new RegExp(`FROM ${SECTIONS[section]} `));
      return [Array.from({ length: count }, (_, i) => ({ id: i + 1, slug: `s${i}`, title: 't' }))];
    },
  };
  const queries = loadTs('lib/queries.ts', { react: { cache: (fn) => fn }, './db': { __esModule: true, default: pool } });
  return loadTs(`app/${section}/category/[categorySlug]/layout.tsx`, { '@/lib/queries': queries });
}

for (const section of Object.keys(SECTIONS)) {
  test(`${section}: fewer than 3 items is "noindex, follow"; 3 is indexed; the page opens either way`, async () => {
    const props = { children: 'page', params: Promise.resolve({ categorySlug: 'cashback' }) };
    for (const count of [0, 2]) {
      const thin = layout(section, count);
      const metadata = await thin.generateMetadata(props);
      assert.deepEqual(metadata.robots, { index: false, follow: true }, `${count} items`);
      assert.equal(metadata.alternates.canonical, `https://rafdeals.com/${section}/category/cashback`);
      await assert.doesNotReject(() => thin.default(props));
    }
    assert.equal((await layout(section, 3).generateMetadata(props)).robots, undefined);
  });
}

test('menus and chips hide a category only when it has no item at all', () => {
  const { linkableCategories } = loadTs('lib/listing.ts');
  const one = { ...CATEGORY, has_offers: 1 };
  const empty = { ...CATEGORY, has_offers: 0 };
  assert.deepEqual(linkableCategories([one, empty], 'offers'), [one]);
});
