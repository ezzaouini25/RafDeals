// Run: node --test scripts/tests/migration.test.mjs
//
// The roles migration is run by hand. These checks keep it in step with the code; they do
// not run any SQL.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { root } from './load-ts.mjs';

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const statements = (file) => read(`docs/migrations/${file}`).replace(/--.*$/gm, '').replace(/\s+/g, ' ');

const up = statements('2026-12-roles-audit-stats.sql');
const down = statements('2026-12-roles-audit-stats.rollback.sql');

test('the code finds every column and table it looks for', () => {
  for (const table of ['offers', 'deals', 'articles']) {
    const alter = up.match(new RegExp(`ALTER TABLE ${table} ([^;]*);`))[1];
    for (const column of ['created_by', 'review_status', 'review_note']) assert.match(alter, new RegExp(`ADD COLUMN ${column} `));
  }
  const log = up.match(/CREATE TABLE IF NOT EXISTS admin_audit_log \((.*?)\);/)[1];
  const written = read('lib/audit.ts').match(/INSERT INTO admin_audit_log \(([^)]*)\)/)[1].split(',');
  for (const column of [...written, 'id', 'created_at']) assert.match(log, new RegExp(`\\b${column.trim()} `));
});

test('session_version starts at 1: 0 marks a sign-in from before the migration', () => {
  assert.match(up, /ADD COLUMN session_version INT NOT NULL DEFAULT 1/);
});

test('existing content stays approved, and nothing is published or unpublished', () => {
  assert.equal((up.match(/review_status VARCHAR\(10\) NOT NULL DEFAULT 'approved'/g) ?? []).length, 3);
  assert.doesNotMatch(up, /comments_testimonials/);
  for (const update of up.match(/UPDATE [^;]*;/g)) {
    assert.doesNotMatch(update.split(" WHERE ")[0], /is_active|is_approved/, "no row is given a new visibility");
  }
});

test('only one account is promoted, and no editor is given more rights', () => {
  const updates = up.match(/UPDATE [^;]*;/g);
  assert.equal(updates.length, 1);
  assert.match(updates[0], /SET role = 'owner' WHERE id = \(.*MIN\(id\).*role = 'admin'/);
});

test('the rollback turns the owner back into an admin and removes what was added', () => {
  assert.match(down, /UPDATE users SET role = 'admin' WHERE role = 'owner'/);
  for (const column of ['session_version', 'must_change_password', 'created_by', 'review_status', 'review_note']) {
    assert.match(down, new RegExp(`DROP COLUMN ${column}`));
  }
  assert.match(down, /DROP TABLE IF EXISTS admin_audit_log/);
});
