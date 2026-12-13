// Run: node --test scripts/tests/counters.test.mjs
//
// The counters page makes its one row when the table is empty. The database is a fake
// that, like MySQL, refuses an INSERT whose columns and values do not match in number.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { beforeEach } from 'node:test';
import { loadTs, root } from './load-ts.mjs';
import { fakeGuard } from './fake-guard.mjs';

let table;
let statements;
beforeEach(() => {
  table = [];
  statements = [];
});

const pool = {
  execute: async (sql, params = []) => {
    const text = sql.replace(/\s+/g, ' ').trim();
    statements.push(text);
    const insert = text.match(/^INSERT INTO homepage_counters \(([^)]*)\) VALUES \(([^)]*)\)$/);
    if (insert) {
      const columns = insert[1].split(',').map((name) => name.trim());
      const values = insert[2].split(',').map((value) => value.trim());
      if (columns.length !== values.length) {
        throw Object.assign(new Error(`Column count doesn't match value count at row 1`), { code: 'ER_WRONG_VALUE_COUNT_ON_ROW' });
      }
      table.push({ id: 1, ...Object.fromEntries(columns.map((name, i) => [name, Number(values[i])])) });
      return [{ affectedRows: 1, insertId: 1 }];
    }
    if (/^SELECT \* FROM homepage_counters/.test(text)) return [table.slice(0, 1)];
    throw new Error(`unexpected statement: ${text}`);
  },
};

const route = () =>
  loadTs('app/api/admin/counters/route.ts', {
    '@/lib/db': { __esModule: true, default: pool },
    '@/lib/admin-guard': fakeGuard('owner', { rolesActive: true }),
    '@/lib/audit': { audit: async () => {} },
    '@/lib/revalidate': { refreshHomepage() {} },
  });

test('an empty counters table gets its one row, with as many values as columns', async () => {
  const quiet = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.join(' '));
  try {
    const response = await route().GET();
    assert.equal(response.status, 200, logged.join('\n'));
    const row = await response.json();
    assert.deepEqual(
      { total_offers: row.total_offers, total_deals: row.total_deals, total_articles: row.total_articles, total_clicks: row.total_clicks },
      { total_offers: 0, total_deals: 0, total_articles: 0, total_clicks: 0 },
    );
    assert.equal(row.is_live, 0, 'nothing is shown on the homepage until the owner switches it on');
    assert.equal(table.length, 1);
  } finally {
    console.error = quiet;
  }
});

test('a second visit does not add another row', async () => {
  await route().GET();
  await route().GET();
  assert.equal(table.length, 1);
  assert.equal(statements.filter((sql) => sql.startsWith('INSERT')).length, 1);
});

// The same kind of mistake anywhere: an INSERT whose column list and value list differ in length.
// Statements built with ${...} pieces are skipped; they are checked by the tests of their routes.
function sourceFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(rel));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(rel);
  }
  return out;
}
const topLevelCount = (list) => {
  let depth = 0;
  let count = list.trim() ? 1 : 0;
  for (const character of list) {
    if (character === '(') depth++;
    else if (character === ')') depth--;
    else if (character === ',' && depth === 0) count++;
  }
  return count;
};

test('every INSERT in the code has as many values as columns', () => {
  const wrong = [];
  let checked = 0;
  for (const file of ['app', 'lib', 'scripts'].flatMap(sourceFiles)) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    for (const match of source.matchAll(/INSERT\s+(?:IGNORE\s+)?INTO\s+\w+\s*\(([^)]*)\)\s*VALUES\s*\(((?:[^()]|\([^()]*\))*)\)/gi)) {
      if (match[0].includes('${')) continue;
      checked++;
      if (topLevelCount(match[1]) !== topLevelCount(match[2])) wrong.push(`${file}: ${match[0].replace(/\s+/g, ' ').slice(0, 110)}`);
    }
  }
  assert.ok(checked > 10, `only ${checked} INSERT statements were found`);
  assert.deepEqual(wrong, []);
});
