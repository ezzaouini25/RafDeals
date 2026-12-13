// Every rule of scripts/db-edit.mjs, on an in-memory fake database. Nothing here can reach a real one.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fakeDb } from './fake-sql.mjs';
import { run } from '../db-edit.mjs';
import { checkMigration, dangerousValue, hunks, lastApplyAge, MAX_ROWS, validateBatch } from '../lib/db-safe.mjs';

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dbedit-'));
  fs.mkdirSync(path.join(root, 'docs', 'db-edits'), { recursive: true });
  fs.mkdirSync(path.join(root, 'docs', 'migrations'), { recursive: true });
  return root;
}
function write(root, rel, data) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  return rel;
}
const base = (db, root, extra = {}) => ({ connect: async () => db, out: () => {}, root, now: new Date('2026-12-12T10:00:00Z'), nowMs: Date.parse('2026-12-12T10:00:00Z'), ...extra });
const writes = (db) => db.calls.filter((c) => !/^\s*SELECT/i.test(c.sql));

test('a valid update is accepted and only one row per statement is written, by primary key', async () => {
  const db = fakeDb(), root = workspace();
  const file = write(root, 'docs/db-edits/001-a.json', [{ table: 'offers', id: 1, set: { title: 'New title', meta_description: 'A fresh description.' } }]);
  const dry = await run([file], base(db, root));
  assert.equal(dry.applied, false);
  await run([file, '--apply', '--confirm', dry.planId], base(db, root));
  assert.equal(db.row('offers', 1).title, 'New title');
  const sql = writes(db).map((c) => c.sql);
  assert.equal(sql.length, 1);
  assert.match(sql[0], /^UPDATE `offers` SET .* WHERE id = \?$/);
});

test('the default is a dry run: nothing is written, nothing is saved but the report', async () => {
  const db = fakeDb(), root = workspace();
  const file = write(root, 'docs/db-edits/002-b.json', [{ table: 'offers', id: 1, set: { title: 'Changed' } }]);
  const result = await run([file], base(db, root));
  assert.equal(result.applied, false);
  assert.equal(db.row('offers', 1).title, 'Old title');
  assert.equal(writes(db).length, 0);
  assert.ok(fs.existsSync(path.join(root, 'reports', 'db-edits', '002.md')));
  assert.ok(!fs.existsSync(path.join(root, 'backups')));
  assert.match(fs.readFileSync(path.join(root, 'reports', 'db-edits', '002.md'), 'utf8'), /Old title/);
});

test('--apply without the plan id, or with a wrong one, writes nothing', async () => {
  const db = fakeDb(), root = workspace();
  const file = write(root, 'docs/db-edits/003-c.json', [{ table: 'offers', id: 1, set: { title: 'Changed' } }]);
  await assert.rejects(run([file, '--apply'], base(db, root)), /Not confirmed/);
  await assert.rejects(run([file, '--apply', '--confirm', 'nope'], base(db, root)), /Not confirmed|does not match/);
  assert.equal(db.row('offers', 1).title, 'Old title');
  assert.equal(writes(db).length, 0);
});

test('a typed yes at a terminal counts, anything else does not', async () => {
  const root = workspace();
  const file = write(root, 'docs/db-edits/004-d.json', [{ table: 'offers', id: 1, set: { title: 'Typed' } }]);
  const no = fakeDb();
  await assert.rejects(run([file, '--apply'], base(no, root, { ask: async () => 'maybe' })), /Not confirmed/);
  assert.equal(no.row('offers', 1).title, 'Old title');
  const yes = fakeDb();
  await run([file, '--apply'], base(yes, root, { ask: async () => ' Yes ' }));
  assert.equal(yes.row('offers', 1).title, 'Typed');
});

test('old values are saved to backups/db-edits before the write, with the changed columns only', async () => {
  const db = fakeDb(), root = workspace();
  const file = write(root, 'docs/db-edits/005-e.json', [{ table: 'offers', id: 1, set: { title: 'Fresh' } }]);
  const dry = await run([file], base(db, root));
  const done = await run([file, '--apply', '--confirm', dry.planId], base(db, root));
  const backup = JSON.parse(fs.readFileSync(done.backupFile, 'utf8'));
  assert.deepEqual(backup.entries[0].columns, ['title']);
  assert.equal(backup.entries[0].before.title, 'Old title');
  assert.ok(done.backupFile.includes(path.join('backups', 'db-edits')));
});

test('rollback puts the old values back (dry run first, then --apply)', async () => {
  const db = fakeDb(), root = workspace();
  const file = write(root, 'docs/db-edits/006-f.json', [{ table: 'offers', id: 1, set: { title: 'Fresh', description: 'new text' } }]);
  const dry = await run([file], base(db, root));
  const done = await run([file, '--apply', '--confirm', dry.planId], base(db, root));
  assert.equal(db.row('offers', 1).title, 'Fresh');
  const rel = path.relative(root, done.backupFile);
  const preview = await run(['--rollback', rel], base(db, root));
  assert.equal(preview.applied, false);
  assert.equal(db.row('offers', 1).title, 'Fresh');
  await run(['--rollback', rel, '--apply', '--confirm', preview.planId], base(db, root));
  assert.equal(db.row('offers', 1).title, 'Old title');
  assert.equal(db.row('offers', 1).description, 'old description');
});

test('rollback of an insert switches the row off and never deletes it', async () => {
  const db = fakeDb(), root = workspace();
  const file = write(root, 'docs/db-edits/007-g.json', [{ table: 'categories', insert: { name: 'Insurance', slug: 'insurance', is_active: 1, for_offers: 1, for_deals: 0, for_articles: 0 } }]);
  const dry = await run([file], base(db, root));
  const done = await run([file, '--apply', '--confirm', dry.planId], base(db, root));
  assert.equal(db.count('categories'), 2);
  const rel = path.relative(root, done.backupFile);
  const preview = await run(['--rollback', rel], base(db, root));
  await run(['--rollback', rel, '--apply', '--confirm', preview.planId], base(db, root));
  assert.equal(db.count('categories'), 2);
  assert.equal(db.sqlite.prepare("SELECT is_active FROM categories WHERE slug = 'insurance'").get().is_active, 0);
  assert.ok(!db.calls.some((c) => /DELETE/i.test(c.sql)));
});

test('one transaction per batch: a failure half way leaves every row as it was', async () => {
  const db = fakeDb(), root = workspace();
  const file = write(root, 'docs/db-edits/008-h.json', [
    { table: 'offers', id: 1, set: { title: 'One' } },
    { table: 'offers', id: 2, set: { title: 'Two' } },
  ]);
  const dry = await run([file], base(db, root));
  db.failOn = (sql, params) => /^UPDATE/.test(sql) && params.includes(2);
  await assert.rejects(run([file, '--apply', '--confirm', dry.planId], base(db, root)), /forced failure/);
  assert.equal(db.row('offers', 1).title, 'Old title');
  assert.equal(db.row('offers', 2).title, 'Second');
});

test('a pause is forced between two batches', async () => {
  const root = workspace();
  const first = write(root, 'docs/db-edits/009-a.json', [{ table: 'offers', id: 1, set: { title: 'First' } }]);
  const second = write(root, 'docs/db-edits/010-b.json', [{ table: 'offers', id: 2, set: { title: 'Second batch' } }]);
  const db = fakeDb();
  const at = Date.parse('2026-12-12T10:00:00Z');
  const p1 = await run([first], base(db, root));
  const done = await run([first, '--apply', '--confirm', p1.planId], base(db, root));
  fs.utimesSync(done.backupFile, new Date(at), new Date(at));
  const p2 = await run([second], base(db, root));
  await assert.rejects(run([second, '--apply', '--confirm', p2.planId], base(db, root, { nowMs: at + 10_000 })), /Wait \d+ more seconds/);
  assert.equal(db.row('offers', 2).title, 'Second');
  await run([second, '--apply', '--confirm', p2.planId], base(db, root, { now: new Date('2026-12-12T10:05:00Z'), nowMs: at + 120_000 }));
  assert.equal(db.row('offers', 2).title, 'Second batch');
  assert.equal(lastApplyAge(path.join(root, 'nothing')), Infinity);
});

test('at most 25 rows per batch', () => {
  const rows = Array.from({ length: MAX_ROWS + 1 }, (_, i) => ({ table: 'offers', id: i + 1, set: { title: 'x' } }));
  assert.match(validateBatch(rows).errors.join(' '), /at most 25/);
  assert.deepEqual(validateBatch(rows.slice(0, MAX_ROWS)).errors, []);
});

test('only the listed tables and columns can be changed', () => {
  const bad = (entry) => validateBatch([entry]).errors.join(' ');
  assert.match(bad({ table: 'users', id: 1, set: { username: 'x' } }), /not one this tool may change/);
  for (const table of ['sessions', 'settings', 'advertisements', 'admin_audit_log', 'header_scripts', 'subscribers']) {
    assert.match(bad({ table, id: 1, set: { a: 1 } }), /not one this tool may change/);
  }
  for (const column of ['slug', 'offer_link', 'cover_image', 'payout_amount', 'rating', 'views', 'author_id', 'last_checked_at', 'checked_by', 'review_status', 'created_by', 'id']) {
    assert.match(bad({ table: 'offers', id: 1, set: { [column]: 'x' } }), /cannot be changed/, column);
  }
  assert.match(bad({ table: 'articles', id: 1, set: { promo_code: 'x' } }), /cannot be changed/);
  assert.match(bad({ table: 'legal_pages', id: 1, set: { slug: 'x' } }), /cannot be changed/);
  assert.equal(bad({ table: 'deals', id: 1, set: { promo_code: 'SAVE', faq: '[]', how_it_works: '[]' } }), '');
});

test('an update needs a primary key: no id, no where, no extra keys', () => {
  const bad = (entry) => validateBatch([entry]).errors.join(' ');
  assert.match(bad({ table: 'offers', set: { title: 'x' } }), /primary key/);
  assert.match(bad({ table: 'offers', id: '1 OR 1=1', set: { title: 'x' } }), /primary key/);
  assert.match(bad({ table: 'offers', id: 0, set: { title: 'x' } }), /primary key/);
  assert.match(bad({ table: 'offers', id: 1, where: '1=1', set: { title: 'x' } }), /unexpected keys/);
  assert.match(bad({ table: 'offers', id: 1, set: {} }), /set must name/);
  assert.match(validateBatch([{ table: 'offers', id: 1, set: { title: 'a' } }, { table: 'offers', id: 1, set: { title: 'b' } }]).errors.join(' '), /appears twice/);
});

test('rows can only be inserted into categories (and the legal page of the legal batch)', () => {
  const bad = (entry) => validateBatch([entry]).errors.join(' ');
  for (const table of ['offers', 'deals', 'articles', 'users', 'settings']) assert.match(bad({ table, insert: { title: 'x', slug: 'x' } }), /can only be inserted/, table);
  assert.equal(bad({ table: 'categories', insert: { name: 'Insurance', slug: 'insurance' } }), '');
  assert.match(bad({ table: 'categories', insert: { name: 'X', slug: 'Bad Slug' } }), /slug/);
  assert.match(bad({ table: 'categories', insert: { slug: 'x' } }), /name is required/);
  assert.match(bad({ table: 'categories', insert: { name: 'x', slug: 'x', id: 5 } }), /cannot be inserted/);
});

test('values with script, javascript: or event handlers are refused', () => {
  for (const value of ['<script>alert(1)</script>', '<SCRIPT src=x>', '<a href="javascript:alert(1)">x</a>', '<a href=" JavaScript :x">', '<img src=x onerror=alert(1)>', '<div class="a" onclick="x()">']) {
    assert.ok(dangerousValue(value), value);
    assert.match(validateBatch([{ table: 'offers', id: 1, set: { content: value } }]).errors.join(' '), /contains/, value);
  }
  for (const value of ['<p>Plain <a href="https://example.com" rel="sponsored">link</a></p>', 'We love online shopping', 'Use the button to continue']) assert.equal(dangerousValue(value), null, value);
  assert.match(validateBatch([{ table: 'offers', id: 1, set: { title: { a: 1 } } }]).errors.join(' '), /only text/);
});

test('a batch with a problem is refused as a whole and writes nothing', async () => {
  const db = fakeDb(), root = workspace();
  const file = write(root, 'docs/db-edits/011-x.json', [{ table: 'offers', id: 1, set: { title: 'Fine' } }, { table: 'users', id: 1, set: { username: 'x' } }]);
  await assert.rejects(run([file, '--apply', '--confirm', 'x'], base(db, root)), /refused/);
  assert.equal(db.calls.length, 0);
});

test('a missing row or a missing column stops the plan before anything is written', async () => {
  const db = fakeDb(), root = workspace();
  const missingRow = write(root, 'docs/db-edits/012-a.json', [{ table: 'offers', id: 99, set: { title: 'x' } }]);
  await assert.rejects(run([missingRow], base(db, root)), /has problems/);
  const missingColumn = write(root, 'docs/db-edits/013-b.json', [{ table: 'offers', id: 1, set: { faq: '[]' } }]);
  await assert.rejects(run([missingColumn], base(db, root)), /has problems/);
  assert.equal(writes(db).length, 0);
});

test('a slug that exists is not inserted twice', async () => {
  const db = fakeDb(), root = workspace();
  const file = write(root, 'docs/db-edits/014-c.json', [{ table: 'categories', insert: { name: 'Finance 2', slug: 'finance' } }]);
  await assert.rejects(run([file], base(db, root)), /has problems/);
});

test('no statement the tool sends is a DELETE, DROP, TRUNCATE, or an UPDATE without id', async () => {
  const db = fakeDb(), root = workspace();
  const file = write(root, 'docs/db-edits/015-d.json', [
    { table: 'offers', id: 1, set: { title: 'a' } }, { table: 'deals', id: 1, set: { title: 'b' } },
    { table: 'articles', id: 1, set: { title: 'c' } }, { table: 'legal_pages', id: 1, set: { title: 'd' } },
    { table: 'categories', insert: { name: 'New', slug: 'new-one' } },
  ]);
  const dry = await run([file], base(db, root));
  await run([file, '--apply', '--confirm', dry.planId], base(db, root));
  for (const { sql } of db.calls) {
    assert.ok(!/\b(DELETE|DROP|TRUNCATE|REPLACE)\b/i.test(sql), sql);
    if (/^UPDATE/i.test(sql)) assert.match(sql, /WHERE id = \?$/);
  }
  assert.equal(writes(db).length, 5);
});

// ---------------------------------------------------------------- migrations

const REAL = path.join(import.meta.dirname, '..', '..', 'docs', 'migrations');

test('the Phase 3 and Phase 5B migration files pass the allow list', () => {
  for (const name of ['2026-12-offer-deal-fields.sql', '2026-12-reward-payment-fields.sql']) {
    const { problems, statements } = checkMigration(fs.readFileSync(path.join(REAL, name), 'utf8'));
    assert.deepEqual(problems, [], name);
    assert.ok(statements.length > 0);
  }
});

test('the roles migration is refused by name and by content', async () => {
  const sql = fs.readFileSync(path.join(REAL, '2026-12-roles-audit-stats.sql'), 'utf8');
  assert.ok(checkMigration(sql).problems.length > 0);
  const root = workspace();
  write(root, 'docs/migrations/2026-12-roles-audit-stats.sql', sql);
  write(root, 'docs/migrations/2026-12-roles-audit-stats.rollback.sql', '-- x');
  const db = fakeDb();
  await assert.rejects(run(['--migrate', 'docs/migrations/2026-12-roles-audit-stats.sql', '--apply', '--confirm', 'x'], base(db, root)), /never run by this tool/);
  assert.equal(db.calls.length, 0);
  // even under another name the content is refused
  write(root, 'docs/migrations/other.sql', sql);
  write(root, 'docs/migrations/other.rollback.sql', '-- x');
  await assert.rejects(run(['--migrate', 'docs/migrations/other.sql'], base(db, root)), /refused/);
});

test('statements outside the allow list are refused', () => {
  const refused = (sql) => checkMigration(sql).problems.length > 0;
  for (const sql of [
    'DROP TABLE offers', 'DELETE FROM offers WHERE id = 1', 'TRUNCATE offers', 'ALTER TABLE offers DROP COLUMN title',
    'ALTER TABLE offers MODIFY COLUMN title TEXT', 'ALTER TABLE offers RENAME TO x', 'ALTER TABLE users ADD COLUMN x INT',
    'ALTER TABLE sessions ADD COLUMN x INT', 'ALTER TABLE offers ADD COLUMN x INT, DROP COLUMN title',
    'CREATE TABLE users (id INT)', 'CREATE TABLE IF NOT EXISTS admin_audit_log (id INT)', 'CREATE TABLE IF NOT EXISTS notes (id INT, FOREIGN KEY (a) REFERENCES users(id))',
    'CREATE TABLE notes (id INT)', 'INSERT INTO offers (title) VALUES (\'x\')', 'UPDATE offers SET title = \'x\'', 'UPDATE offers SET title = \'x\' WHERE id = 1',
    'SELECT * FROM users', 'GRANT ALL ON *.* TO x', 'ALTER TABLE offers ADD COLUMN x INT; DROP TABLE deals',
    'CREATE INDEX i ON users (username)', "ALTER TABLE offers ADD COLUMN x TEXT COMMENT 'a;b'; DELETE FROM offers",
  ]) assert.ok(refused(sql), sql);
  for (const sql of [
    'ALTER TABLE offers ADD COLUMN note TEXT NULL',
    'CREATE TABLE IF NOT EXISTS notes (id INT PRIMARY KEY, body TEXT)',
    'CREATE INDEX idx_offers_slug ON offers (slug)',
    'ALTER TABLE categories ADD COLUMN sort_order INT NOT NULL DEFAULT 0; UPDATE categories SET sort_order = id WHERE id > 0',
  ]) assert.deepEqual(checkMigration(sql).problems, [], sql);
});

test('a migration needs its rollback file, a dry run first, and the plan id', async () => {
  const root = workspace();
  write(root, 'docs/migrations/m.sql', 'ALTER TABLE offers ADD COLUMN extra_note TEXT NULL;');
  const db = fakeDb();
  await assert.rejects(run(['--migrate', 'docs/migrations/m.sql'], base(db, root)), /no rollback file/);
  write(root, 'docs/migrations/m.rollback.sql', 'ALTER TABLE offers DROP COLUMN extra_note;');
  const lines = [];
  const dry = await run(['--migrate', 'docs/migrations/m.sql'], base(db, root, { out: (l) => lines.push(l) }));
  assert.equal(dry.applied, false);
  assert.ok(lines.join('\n').includes('ALTER TABLE offers ADD COLUMN extra_note TEXT NULL;'), 'the whole file is printed');
  assert.ok(lines.join('\n').includes('m.rollback.sql'), 'the rollback path is printed');
  assert.equal(db.calls.length, 0);
  await assert.rejects(run(['--migrate', 'docs/migrations/m.sql', '--apply'], base(db, root)), /Not confirmed/);
  assert.ok(!(await db.columnsOf('offers')).includes('extra_note'));
  await run(['--migrate', 'docs/migrations/m.sql', '--apply', '--confirm', dry.planId], base(db, root));
  assert.ok((await db.columnsOf('offers')).includes('extra_note'));
  // run again: the column is there already, nothing breaks
  await run(['--migrate', 'docs/migrations/m.sql', '--apply', '--confirm', dry.planId], base(db, root));
});

test('the script never prints a connection setting', () => {
  const source = ['../db-edit.mjs', '../audit-content.mjs', '../lib/db-safe.mjs', '../lib/db-connect.mjs'].map((f) => fs.readFileSync(path.join(import.meta.dirname, f), 'utf8')).join('\n');
  assert.ok(!/console\.(log|error)\([^)]*(DB_HOST|DB_USER|DB_PASSWORD|process\.env)/.test(source));
  // it reads settings from process.env only through db-connect, and never opens a .env file
  assert.ok(!/readFileSync\([^)]*\.env/.test(source));
});

test('a batch marked AFTER DEPLOY can be planned but not applied until --deployed is given', async () => {
  const db = fakeDb(), root = workspace();
  const file = write(root, 'docs/db-edits/AFTER-DEPLOY-x.json', [{ table: 'deals', id: 1, set: { is_active: 0 } }]);
  const dry = await run([file], base(db, root));
  assert.equal(dry.applied, false);
  await assert.rejects(run([file, '--apply', '--confirm', dry.planId], base(db, root)), /AFTER DEPLOY/);
  assert.equal(db.row('deals', 1).is_active, 1);
  await run([file, '--apply', '--confirm', dry.planId, '--deployed'], base(db, root));
  assert.equal(db.row('deals', 1).is_active, 0);
});

test('a long text is shown as the places that changed, with the full text kept in the saved report', async () => {
  const para = (n) => `<p>Sentence number ${n} says something. Another sentence follows it here.</p>`;
  const old = Array.from({ length: 30 }, (_, i) => para(i)).join('');
  const next = old.replace('Sentence number 7 says', 'Sentence number 7 states').replace('number 21 says', 'number 21 reports');
  const parts = hunks(old, next);
  assert.equal(parts.length, 2);
  assert.match(parts[0].before, /number 7 says/);
  assert.match(parts[0].after, /number 7 states/);
  const db = fakeDb(), root = workspace();
  db.sqlite.prepare('UPDATE offers SET content = ? WHERE id = 1').run(old);
  const file = write(root, 'docs/db-edits/020-long.json', [{ table: 'offers', id: 1, set: { content: next } }]);
  const lines = [];
  await run([file], base(db, root, { out: (l) => lines.push(l) }));
  const shown = lines.join('\n');
  assert.match(shown, /2 places changed/);
  assert.ok(shown.length < old.length / 2, 'the terminal text is short');
  assert.ok(fs.readFileSync(path.join(root, 'reports', 'db-edits', '020.md'), 'utf8').length > old.length * 2 - 100, 'the saved report is complete');
});
