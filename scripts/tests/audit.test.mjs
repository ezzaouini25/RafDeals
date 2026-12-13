// Run: node --test scripts/tests/audit.test.mjs
//
// The activity log: it stores short facts, and its failures stay out of the way.

import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './load-ts.mjs';

function load(execute) {
  return loadTs('lib/audit.ts', { '@/lib/db': { __esModule: true, default: { execute } } });
}
const columns = [[{ table_name: 'admin_audit_log', column_name: 'action' }]];

test('without the table nothing is written', async () => {
  const sent = [];
  const { audit } = load(async (sql) => {
    sent.push(sql);
    return [[]];
  });
  await audit({ id: 1, role: 'owner' }, 'edited', 'offer', 2, 'Title');
  assert.equal(sent.length, 1);
  assert.match(sent[0], /information_schema/);
});

test('a summary is cut short and a bad id is left out', async () => {
  let row;
  const { audit } = load(async (sql, params) => {
    if (sql.includes('information_schema')) return columns;
    row = params;
    return [{}];
  });
  await audit({ id: 1, role: 'owner', username: 'o' }, 'edited', 'offer', 'x', 'a'.repeat(900));
  assert.equal(row[6], null);
  assert.equal(row[7].length, 200);
});

test('a failing log does not fail the action, and logs only the error code', async () => {
  const { audit } = load(async (sql) => {
    if (sql.includes('information_schema')) return columns;
    throw Object.assign(new Error('Data too long: private text'), { code: 'ER_DATA_TOO_LONG' });
  });
  const logged = [];
  const real = console.warn;
  console.warn = (...args) => logged.push(args.join(' '));
  try {
    await audit({ id: 1, role: 'owner' }, 'edited', 'offer', 2, 'private text');
  } finally {
    console.warn = real;
  }
  assert.match(logged.join(), /ER_DATA_TOO_LONG/);
  assert.doesNotMatch(logged.join(), /private text/);
});

test('an edit that switches an item is named after the switch', () => {
  const { editAction } = load(async () => [[]]);
  const set = ['title = ?', 'is_active = ?'];
  assert.equal(editAction({ is_active: 0 }, set, ['t', 1]), 'published');
  assert.equal(editAction({ is_active: 1 }, set, ['t', 0]), 'unpublished');
  assert.equal(editAction({ is_active: 1 }, set, ['t', 1]), 'edited');
  assert.equal(editAction({ is_active: 1 }, ['title = ?'], ['t']), 'edited');
});
