// An in-memory fake of the database adapter of scripts/lib/db-safe.mjs, on SQLite.
// No test can reach a real database through it.

import { DatabaseSync } from 'node:sqlite';

export function fakeDb(extra = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE offers (id INTEGER PRIMARY KEY, title TEXT, slug TEXT, content TEXT, description TEXT, meta_title TEXT,
      meta_description TEXT, category_id INTEGER, is_active INTEGER, offer_link TEXT, payout_amount TEXT, views INTEGER,
      last_checked_at TEXT, checked_by TEXT);
    CREATE TABLE deals (id INTEGER PRIMARY KEY, title TEXT, slug TEXT, content TEXT, meta_title TEXT, meta_description TEXT,
      category_id INTEGER, is_active INTEGER, offer_link TEXT, promo_code TEXT);
    CREATE TABLE articles (id INTEGER PRIMARY KEY, title TEXT, slug TEXT, content TEXT, description TEXT, meta_title TEXT,
      meta_description TEXT, category_id INTEGER, is_active INTEGER);
    CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT, slug TEXT, type TEXT, is_active INTEGER, for_offers INTEGER,
      for_deals INTEGER, for_articles INTEGER);
    CREATE TABLE legal_pages (id INTEGER PRIMARY KEY, title TEXT, slug TEXT, content TEXT, meta_title TEXT, meta_description TEXT,
      is_published INTEGER, updated_at TEXT);
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, password_hash TEXT);
    INSERT INTO offers (id, title, slug, content, description, category_id, is_active, offer_link, views) VALUES
      (1, 'Old title', 'offer-one', '<p>Old text</p>', 'old description', 1, 1, 'https://merchant.example/aff?id=1', 10),
      (2, 'Second', 'offer-two', '<p>Two</p>', NULL, 1, 1, 'https://merchant.example/aff?id=2', 5);
    INSERT INTO deals (id, title, slug, content, category_id, is_active, offer_link) VALUES (1, 'A deal', 'a-deal', '<p>deal</p>', 1, 1, 'https://m.example/d');
    INSERT INTO articles (id, title, slug, content, category_id, is_active) VALUES (1, 'An article', 'an-article', '<p>article</p>', 1, 1);
    INSERT INTO categories (id, name, slug, type, is_active, for_offers, for_deals, for_articles) VALUES (1, 'Finance', 'finance', 'both', 1, 1, 1, 1);
    INSERT INTO legal_pages (id, title, slug, content, is_published, updated_at) VALUES (1, 'Terms', 'terms-of-service', '<p>x</p>', 1, '2026-01-01 00:00:00');
    INSERT INTO users (id, username, password_hash) VALUES (1, 'owner', 'hash');
  `);
  const calls = [];
  const db = {
    sqlite,
    calls,
    failOn: null,
    async execute(sql, params = []) {
      calls.push({ sql, params });
      if (db.failOn && db.failOn(sql, params)) throw new Error('forced failure');
      const bound = params.map((p) => (typeof p === 'boolean' ? Number(p) : p));
      if (/^\s*(SELECT|PRAGMA)/i.test(sql)) return [sqlite.prepare(sql).all(...bound).map((r) => ({ ...r })), []];
      const result = sqlite.prepare(sql).run(...bound);
      return [{ affectedRows: Number(result.changes), insertId: Number(result.lastInsertRowid) }, []];
    },
    async begin() { sqlite.exec('BEGIN'); },
    async commit() { sqlite.exec('COMMIT'); },
    async rollback() { sqlite.exec('ROLLBACK'); },
    async columnsOf(table) { return sqlite.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name); },
    async close() {},
    row: (table, id) => ({ ...sqlite.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) }),
    count: (table) => sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n,
    ...extra,
  };
  return db;
}
