// Run: node --test scripts/tests/contacts-delete.test.mjs
//
// Deleting a contact message: owner and admin only, by id, written to the activity log
// without the sender's details. The database is a fake.

import assert from 'node:assert/strict';
import path from 'node:path';
import test, { beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';
import { fakeGuard } from './fake-guard.mjs';

const { NextRequest } = createRequire(path.join(root, 'package.json'))('next/server');

let queries;
let exists;
beforeEach(() => {
  queries = [];
  exists = true;
});

const pool = {
  execute: async (sql, params = []) => {
    queries.push({ sql: sql.replace(/\s+/g, ' ').trim(), params });
    if (sql.includes('information_schema')) return [[{ table_name: 'admin_audit_log', column_name: 'action' }]];
    if (/^\s*SELECT id FROM contact_messages/.test(sql)) return [exists ? [{ id: 7 }] : []];
    return [{ affectedRows: 1, insertId: 1 }];
  },
};

const route = (role) =>
  loadTs('app/api/admin/contacts/route.ts', {
    '@/lib/db': { __esModule: true, default: pool },
    '@/lib/admin-guard': fakeGuard(role, { rolesActive: true, id: 4 }),
  });
const call = (role, body) =>
  route(role).DELETE(new NextRequest('http://localhost/api/admin/contacts', {
    method: 'DELETE',
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }));
const deletes = () => queries.filter((q) => q.sql.startsWith('DELETE'));

test('owner and admin delete a message and the log records who, with the number only', async () => {
  for (const role of ['owner', 'admin']) {
    queries.length = 0;
    const res = await call(role, { id: 7 });
    assert.equal(res.status, 200, role);
    assert.deepEqual(deletes().map((q) => q.sql), ['DELETE FROM contact_messages WHERE id = ?']);
    assert.deepEqual(deletes()[0].params, [7]);
    const log = queries.find((q) => q.sql.startsWith('INSERT INTO admin_audit_log'));
    assert.ok(log, 'an activity entry is written');
    assert.deepEqual([log.params[4], log.params[5], log.params[6], log.params[7]], ['deleted', 'contact message', 7, null]);
  }
});

test('an editor is refused and nothing is read or deleted', async () => {
  const res = await call('editor', { id: 7 });
  assert.equal(res.status, 403);
  assert.deepEqual(queries, []);
});

test('missing, empty or odd ids answer 400 and delete nothing', async () => {
  for (const body of [{}, { id: null }, { id: '' }, { id: 0 }, { id: -3 }, { id: 1.5 }, { id: '7' }, { id: [7] }, { id: { a: 1 } }, '', 'not json', 'null']) {
    queries.length = 0;
    const res = await call('admin', body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.deepEqual(queries, [], JSON.stringify(body));
  }
});

test('a message that is not there answers 404 and is not logged', async () => {
  exists = false;
  assert.equal((await call('owner', { id: 99 })).status, 404);
  assert.deepEqual(deletes(), []);
  assert.ok(!queries.some((q) => q.sql.startsWith('INSERT INTO admin_audit_log')));
});

test('a database failure answers a short message without technical text', async () => {
  const failing = { execute: async () => { throw Object.assign(new Error("You have an error in your SQL syntax near 'FROM'"), { code: 'ER_PARSE_ERROR' }); } };
  const { DELETE } = loadTs('app/api/admin/contacts/route.ts', {
    '@/lib/db': { __esModule: true, default: failing },
    '@/lib/admin-guard': fakeGuard('owner', { rolesActive: true }),
  });
  const real = console.error;
  console.error = () => {};
  const res = await DELETE(new NextRequest('http://localhost/api/admin/contacts', { method: 'DELETE', body: '{"id":7}' }));
  console.error = real;
  assert.equal(res.status, 500);
  assert.doesNotMatch(JSON.stringify(await res.json()), /SQL|syntax|FROM/i);
});
