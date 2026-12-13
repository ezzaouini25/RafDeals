// The rules of scripts/db-edit.mjs, with no connection of its own: every function takes a
// small database adapter { execute(sql, params), begin(), commit(), rollback(), columnsOf(table) },
// so the tests run them on an in-memory fake and the command line runs them on the real one.
//
// What the tool may do: UPDATE one row by primary key, on a fixed list of content tables and
// columns, in one transaction per batch; INSERT into categories (and the legal page that a
// legal page batch needs); run a migration file made only of safe statements. Nothing else.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MAX_ROWS = 25;
export const PAUSE_MS = 60_000;

const NEW_ITEM_FIELDS = [
  'reward_type', 'reward_amount', 'reward_unit', 'main_condition', 'audience',
  'eligible_regions', 'payment_methods', 'reward_delivery', 'how_it_works', 'faq',
];
const ITEM_COLUMNS = [
  'title', 'description', 'content', 'brand_name', 'meta_title', 'meta_description', 'meta_keywords',
  'category_id', 'is_active', 'requirements', 'cost_note', ...NEW_ITEM_FIELDS,
];

// Columns an UPDATE may set, per table. Never listed on purpose: slug, links, images, prices,
// ratings, counts, authors, dates of checking (last_checked_at, checked_by), review and session
// columns, and everything of the account tables.
export const UPDATE_COLUMNS = {
  offers: ITEM_COLUMNS,
  deals: [...ITEM_COLUMNS, 'promo_code'],
  articles: ['title', 'description', 'content', 'meta_title', 'meta_description', 'meta_keywords', 'category_id', 'is_active'],
  categories: ['name', 'type', 'is_active', 'for_offers', 'for_deals', 'for_articles', 'description', 'icon_key', 'sort_order', 'seo_title', 'seo_description'],
  legal_pages: ['title', 'content', 'meta_title', 'meta_description', 'is_published', 'updated_at'],
};

export const INSERT_COLUMNS = {
  categories: ['name', 'slug', 'type', 'is_active', 'for_offers', 'for_deals', 'for_articles', 'description', 'icon_key', 'sort_order', 'seo_title', 'seo_description'],
  // a legal page that is missing (legal pages batch only)
  legal_pages: ['title', 'slug', 'content', 'meta_title', 'meta_description', 'is_published'],
};
const INSERT_REQUIRED = { categories: ['name', 'slug'], legal_pages: ['title', 'slug', 'content'] };

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// ---------------------------------------------------------------- values

// Markup that runs: a script tag, a javascript: address, an inline event handler
export function dangerousValue(text) {
  if (/<\s*script/i.test(text)) return '<script';
  if (/javascript\s*:/i.test(text)) return 'javascript:';
  if (/<[^>]*[\s"'/]on[a-z]+\s*=/i.test(text)) return 'an inline event handler';
  return null;
}

function checkValue(table, column, value) {
  if (value === null) return null;
  if (typeof value === 'boolean') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? null : `${table}.${column}: the number is not finite`;
  if (typeof value !== 'string') return `${table}.${column}: only text, numbers, true/false and null can be stored`;
  const bad = dangerousValue(value);
  return bad ? `${table}.${column}: the value contains ${bad}` : null;
}

// ---------------------------------------------------------------- batch files

export function validateBatch(input) {
  const errors = [];
  const entries = Array.isArray(input) ? input : input?.entries;
  if (!Array.isArray(entries) || entries.length === 0) return { errors: ['The batch has no entries.'], entries: [] };
  if (entries.length > MAX_ROWS) errors.push(`A batch has at most ${MAX_ROWS} rows; this one has ${entries.length}.`);

  const seen = new Set();
  entries.forEach((entry, index) => {
    const at = `Entry ${index + 1}`;
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return errors.push(`${at}: not an object.`);
    const table = entry.table;
    const keys = Object.keys(entry);

    if ('insert' in entry) {
      const extra = keys.filter((k) => !['table', 'insert'].includes(k));
      if (extra.length) errors.push(`${at}: unexpected keys with insert: ${extra.join(', ')}.`);
      if (!INSERT_COLUMNS[table]) return errors.push(`${at}: rows can only be inserted into ${Object.keys(INSERT_COLUMNS).join(' and ')}.`);
      const row = entry.insert;
      if (typeof row !== 'object' || row === null || Array.isArray(row)) return errors.push(`${at}: insert must be an object.`);
      for (const [column, value] of Object.entries(row)) {
        if (!INSERT_COLUMNS[table].includes(column)) errors.push(`${at}: ${table}.${column} cannot be inserted.`);
        const problem = checkValue(table, column, value);
        if (problem) errors.push(`${at}: ${problem}.`);
      }
      for (const column of INSERT_REQUIRED[table]) {
        if (typeof row[column] !== 'string' || row[column].trim() === '') errors.push(`${at}: ${table}.${column} is required.`);
      }
      if (typeof row.slug === 'string' && !SLUG.test(row.slug)) errors.push(`${at}: the slug must be lower case words joined by "-".`);
      return;
    }

    const extra = keys.filter((k) => !['table', 'id', 'set'].includes(k));
    if (extra.length) errors.push(`${at}: unexpected keys: ${extra.join(', ')} (an update is { table, id, set }).`);
    if (!UPDATE_COLUMNS[table]) return errors.push(`${at}: the table "${String(table).slice(0, 40)}" is not one this tool may change.`);
    if (!Number.isSafeInteger(entry.id) || entry.id < 1) return errors.push(`${at}: id must be the primary key, a whole number.`);
    const id = `${table}#${entry.id}`;
    if (seen.has(id)) errors.push(`${at}: ${id} appears twice in the batch.`);
    seen.add(id);
    const set = entry.set;
    if (typeof set !== 'object' || set === null || Array.isArray(set) || Object.keys(set).length === 0) return errors.push(`${at}: set must name the columns to change.`);
    for (const [column, value] of Object.entries(set)) {
      if (!UPDATE_COLUMNS[table].includes(column)) errors.push(`${at}: ${table}.${column} cannot be changed by this tool.`);
      const problem = checkValue(table, column, value);
      if (problem) errors.push(`${at}: ${problem}.`);
    }
  });
  return { errors, entries };
}

// ---------------------------------------------------------------- values for SQL and files

const two = (n) => String(n).padStart(2, '0');
export function plain(value) {
  if (value instanceof Date) {
    return `${value.getFullYear()}-${two(value.getMonth() + 1)}-${two(value.getDate())} ${two(value.getHours())}:${two(value.getMinutes())}:${two(value.getSeconds())}`;
  }
  if (typeof value === 'bigint') return Number(value);
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  return value;
}
// Equal as the database sees it: null with null, 1 with true, "300.00" with 300
function same(a, b) {
  const x = plain(a) ?? null;
  const y = plain(b) ?? null;
  if (x === null || y === null) return x === y;
  const num = (v) => (typeof v === 'boolean' ? Number(v) : typeof v === 'number' ? v : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN);
  if (!Number.isNaN(num(x)) && !Number.isNaN(num(y))) return num(x) === num(y);
  return String(x) === String(y);
}

// ---------------------------------------------------------------- plan

// What a batch would do, looked up in the database: the old row of every update, the changes
// that are real, and an id that stands for exactly this plan.
export async function planBatch(db, entries) {
  const items = [];
  const problems = [];
  for (const [index, entry] of entries.entries()) {
    const at = `Entry ${index + 1}`;
    if ('insert' in entry) {
      const columns = await db.columnsOf(entry.table);
      const missing = Object.keys(entry.insert).filter((c) => !columns.includes(c));
      if (missing.length) { problems.push(`${at}: ${entry.table} has no column ${missing.join(', ')} (is the migration run?).`); continue; }
      const [taken] = await db.execute(`SELECT id FROM \`${entry.table}\` WHERE slug = ? LIMIT 1`, [entry.insert.slug]);
      if (taken.length) { problems.push(`${at}: ${entry.table} already has the slug "${entry.insert.slug}".`); continue; }
      items.push({ kind: 'insert', table: entry.table, row: entry.insert });
      continue;
    }
    const [rows] = await db.execute(`SELECT * FROM \`${entry.table}\` WHERE id = ? LIMIT 1`, [entry.id]);
    if (rows.length === 0) { problems.push(`${at}: ${entry.table} has no row with id ${entry.id}.`); continue; }
    const before = rows[0];
    const missing = Object.keys(entry.set).filter((c) => !(c in before));
    if (missing.length) { problems.push(`${at}: ${entry.table} has no column ${missing.join(', ')} (is the migration run?).`); continue; }
    const changes = {};
    for (const [column, value] of Object.entries(entry.set)) {
      if (!same(before[column], value)) changes[column] = { from: plain(before[column]) ?? null, to: value };
    }
    items.push({ kind: 'update', table: entry.table, id: entry.id, before: Object.fromEntries(Object.entries(before).map(([k, v]) => [k, plain(v) ?? null])), changes });
  }
  const planId = crypto.createHash('sha256').update(JSON.stringify(items)).digest('hex').slice(0, 12);
  return { items, problems, planId, unchanged: items.filter((i) => i.kind === 'update' && Object.keys(i.changes).length === 0).length };
}

// ---------------------------------------------------------------- the diff

const show = (value, full) => {
  if (value === null || value === undefined) return '(empty)';
  const text = String(value);
  return full || text.length <= 500 ? text : `${text.slice(0, 300)} [... ${text.length} characters in all]`;
};

// The places where a long text differs: each is the old and the new wording with a little
// context. Chunks end at a tag or a sentence, matched with a longest-common-subsequence.
export function hunks(from, to) {
  const split = (s) => String(s).split(/(?<=>)|(?<=[.!?]\s)/).filter((c) => c !== '');
  const a = split(from), b = split(to);
  const w = b.length + 1;
  const table = new Uint32Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    table[i * w + j] = a[i] === b[j] ? table[(i + 1) * w + j + 1] + 1 : Math.max(table[(i + 1) * w + j], table[i * w + j + 1]);
  }
  const out = [];
  let i = 0, j = 0, old = [], neu = [];
  const flush = () => {
    if (!old.length && !neu.length) return;
    const x = old.join(''), y = neu.join('');
    let p = 0;
    while (p < x.length && p < y.length && x[p] === y[p]) p++;
    let s = 0;
    while (s < x.length - p && s < y.length - p && x[x.length - 1 - s] === y[y.length - 1 - s]) s++;
    const cut = (text) => text.slice(Math.max(0, p - 50), text.length - s + 50);
    out.push({ before: cut(x), after: cut(y) });
    old = []; neu = [];
  };
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { flush(); i++; j++; }
    else if (j < b.length && (i === a.length || table[i * w + j + 1] >= table[(i + 1) * w + j])) neu.push(b[j++]);
    else old.push(a[i++]);
  }
  flush();
  return out;
}

// The text the owner reads before saying yes. `full` keeps the whole text of every value;
// without it a long text is shown as the places that change.
export function renderDiff(plan, { title = 'Database edit', full = false } = {}) {
  const lines = [`# ${title}`, '', `Plan id: \`${plan.planId}\``, ''];
  const real = plan.items.filter((i) => i.kind === 'insert' || Object.keys(i.changes).length);
  lines.push(`${real.length} row${real.length === 1 ? '' : 's'} would change${plan.unchanged ? ` (${plan.unchanged} already have the new values)` : ''}.`, '');
  for (const item of real) {
    if (item.kind === 'insert') {
      lines.push(`## INSERT into ${item.table}: ${item.row.name ?? item.row.title ?? item.row.slug}`, '');
      for (const [column, value] of Object.entries(item.row)) lines.push(`- **${column}**: ${show(value, full)}`);
      lines.push('');
      continue;
    }
    lines.push(`## ${item.table} #${item.id}: ${show(item.before.title ?? item.before.name ?? item.before.slug, true)}`, '');
    for (const [column, change] of Object.entries(item.changes)) {
      const long = !full && typeof change.from === 'string' && typeof change.to === 'string' && change.from.length > 500 && change.to.length > 500;
      if (long) {
        const parts = hunks(change.from, change.to);
        lines.push(`**${column}** (${parts.length} place${parts.length === 1 ? '' : 's'} changed; ${change.from.length} characters before, ${change.to.length} after)`, '');
        for (const part of parts.slice(0, 40)) lines.push(`- before: \`${part.before.replace(/\s+/g, ' ').slice(0, 400)}\``, `- after:  \`${part.after.replace(/\s+/g, ' ').slice(0, 400)}\``, '');
        if (parts.length > 40) lines.push(`(${parts.length - 40} more places in the saved report)`, '');
        continue;
      }
      lines.push(`**${column}**`, '', '- before:', '', fence(show(change.from, full)), '- after:', '', fence(show(change.to, full)), '');
    }
  }
  return lines.join('\n');
}
const fence = (text) => '```\n' + text.replace(/```/g, "'''") + '\n```';

// ---------------------------------------------------------------- apply and roll back

export function lastApplyAge(backupDir, now = Date.now()) {
  try {
    const times = fs.readdirSync(backupDir).filter((f) => f.endsWith('.json')).map((f) => fs.statSync(path.join(backupDir, f)).mtimeMs);
    return times.length ? now - Math.max(...times) : Infinity;
  } catch {
    return Infinity;
  }
}

async function inTransaction(db, work) {
  await db.begin();
  try {
    const result = await work();
    await db.commit();
    return result;
  } catch (error) {
    await db.rollback();
    throw error;
  }
}

// Writes the plan. The old rows are saved to a file first; the writes run in one transaction.
// `confirm` must be the plan id that was shown, so nothing else than what was read is written.
export async function applyPlan(db, plan, { confirm, backupDir, name, now = new Date(), nowMs = Date.now() }) {
  if (plan.problems.length) throw new Error('The plan has problems; nothing was written.');
  if (confirm !== plan.planId) throw new Error('The confirmation does not match this plan; nothing was written.');
  const real = plan.items.filter((i) => i.kind === 'insert' || Object.keys(i.changes).length);
  if (real.length === 0) throw new Error('There is nothing to change.');
  const wait = PAUSE_MS - lastApplyAge(backupDir, nowMs);
  if (wait > 0) throw new Error(`Another batch was applied a moment ago. Wait ${Math.ceil(wait / 1000)} more seconds, look at the site, then go on.`);

  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(backupDir, `${stamp}.json`);
  const backup = {
    version: 1, created: now.toISOString(), batch: name, planId: plan.planId,
    entries: real.map((i) => (i.kind === 'insert'
      ? { kind: 'insert', table: i.table, slug: i.row.slug }
      : { kind: 'update', table: i.table, id: i.id, columns: Object.keys(i.changes), before: i.before })),
  };
  fs.writeFileSync(backupFile, JSON.stringify(backup, null, 2), { flag: 'wx' });

  await inTransaction(db, async () => {
    for (const item of real) {
      if (item.kind === 'insert') {
        const columns = Object.keys(item.row);
        const [result] = await db.execute(
          `INSERT INTO \`${item.table}\` (${columns.map((c) => `\`${c}\``).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
          columns.map((c) => item.row[c]),
        );
        if (result.affectedRows !== 1) throw new Error(`The insert into ${item.table} did not add one row.`);
        continue;
      }
      const columns = Object.keys(item.changes);
      const [result] = await db.execute(
        `UPDATE \`${item.table}\` SET ${columns.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id = ?`,
        [...columns.map((c) => item.changes[c].to), item.id],
      );
      if (result.affectedRows !== 1) throw new Error(`${item.table} #${item.id}: the update did not change exactly one row.`);
    }
  });
  return { backupFile, rows: real.length };
}

// What a backup file would put back: the old values of the columns that were changed, and
// for a row that was inserted, switching it off (this tool never deletes).
export async function planRollback(db, backup) {
  const items = [];
  const problems = [];
  for (const entry of backup.entries) {
    if (!UPDATE_COLUMNS[entry.table]) { problems.push(`The backup names a table this tool does not change: ${String(entry.table).slice(0, 30)}.`); continue; }
    if (entry.kind === 'insert') {
      const [rows] = await db.execute(`SELECT * FROM \`${entry.table}\` WHERE slug = ? LIMIT 1`, [entry.slug]);
      if (!rows.length) { problems.push(`${entry.table} "${entry.slug}" is not there any more.`); continue; }
      const column = entry.table === 'legal_pages' ? 'is_published' : 'is_active';
      const row = rows[0];
      items.push({ kind: 'update', table: entry.table, id: row.id, before: Object.fromEntries(Object.entries(row).map(([k, v]) => [k, plain(v) ?? null])), changes: same(row[column], 0) ? {} : { [column]: { from: plain(row[column]) ?? null, to: 0 } } });
      continue;
    }
    const bad = entry.columns.filter((c) => !UPDATE_COLUMNS[entry.table].includes(c));
    if (bad.length) { problems.push(`The backup names columns this tool does not change: ${bad.join(', ')}.`); continue; }
    const [rows] = await db.execute(`SELECT * FROM \`${entry.table}\` WHERE id = ? LIMIT 1`, [entry.id]);
    if (!rows.length) { problems.push(`${entry.table} #${entry.id} is not there any more.`); continue; }
    const now = rows[0];
    const changes = {};
    for (const column of entry.columns) {
      const old = entry.before[column] ?? null;
      const problem = checkValue(entry.table, column, old);
      if (problem) { problems.push(problem); continue; }
      if (!same(now[column], old)) changes[column] = { from: plain(now[column]) ?? null, to: old };
    }
    items.push({ kind: 'update', table: entry.table, id: entry.id, before: Object.fromEntries(Object.entries(now).map(([k, v]) => [k, plain(v) ?? null])), changes });
  }
  const planId = crypto.createHash('sha256').update(JSON.stringify(items)).digest('hex').slice(0, 12);
  return { items, problems, planId, unchanged: items.filter((i) => Object.keys(i.changes).length === 0).length };
}

export async function applyRollback(db, plan, { confirm }) {
  if (plan.problems.length) throw new Error('The rollback has problems; nothing was written.');
  if (confirm !== plan.planId) throw new Error('The confirmation does not match this rollback; nothing was written.');
  const real = plan.items.filter((i) => Object.keys(i.changes).length);
  await inTransaction(db, async () => {
    for (const item of real) {
      const columns = Object.keys(item.changes);
      const [result] = await db.execute(
        `UPDATE \`${item.table}\` SET ${columns.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id = ?`,
        [...columns.map((c) => item.changes[c].to), item.id],
      );
      if (result.affectedRows !== 1) throw new Error(`${item.table} #${item.id}: the rollback did not change exactly one row.`);
    }
  });
  return { rows: real.length };
}

// ---------------------------------------------------------------- migration files

const DDL_TABLES = ['offers', 'deals', 'articles', 'categories', 'legal_pages'];
// Never created, altered or filled by a migration of this tool
const PROTECTED = /(^|_)(users?|sessions?|settings?|advertisements?|header_scripts?|admin|audit|subscriptions?|contacts?|members?|testimonials?|reviews?|comments?|sponsors?|counters?)($|_)/i;

export function splitSql(sql) {
  const clean = sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*--.*$/gm, ' ');
  const statements = [];
  let current = '';
  let quote = null;
  for (const ch of clean) {
    if (quote) { current += ch; if (ch === quote) quote = null; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; current += ch; continue; }
    if (ch === ';') { if (current.trim()) statements.push(current.trim().replace(/\s+/g, ' ')); current = ''; continue; }
    current += ch;
  }
  if (quote) statements.push('(unterminated quote)');
  if (current.trim()) statements.push(current.trim().replace(/\s+/g, ' '));
  return statements;
}

function topLevelCommas(text) {
  const parts = [];
  let depth = 0, quote = null, current = '';
  for (const ch of text) {
    if (quote) { current += ch; if (ch === quote) quote = null; continue; }
    if (ch === "'" || ch === '"') { quote = ch; current += ch; continue; }
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(current.trim()); current = ''; continue; }
    current += ch;
  }
  parts.push(current.trim());
  return parts;
}

const IDENT = '`?([a-z_][a-z0-9_]*)`?';
const COLUMN_TYPE = '(?:TINYINT|SMALLINT|INT|BIGINT|DECIMAL|VARCHAR|CHAR|TEXT|MEDIUMTEXT|LONGTEXT|DATE|DATETIME|TIMESTAMP|JSON|TINYINT\\(1\\)|BOOLEAN)(?:\\(\\d+(?:, ?\\d+)?\\))?';
const ADD_COLUMN = new RegExp(`^ADD COLUMN ${IDENT} (${COLUMN_TYPE})((?: UNSIGNED| NOT NULL| NULL| DEFAULT (?:'[^'<>;\\\\]*'|-?\\d+(?:\\.\\d+)?|NULL|CURRENT_TIMESTAMP)| COMMENT '[^'<>;\\\\]*')*)(?: AFTER ${IDENT})?$`, 'i');
const FORBIDDEN_WORDS = /\b(DROP|DELETE|TRUNCATE|RENAME|GRANT|REVOKE|REPLACE|INSERT|CALL|LOAD|OUTFILE|TRIGGER|PROCEDURE|SELECT)\b/i;

// The statements of a migration file that this tool refuses, with the reason; an empty list
// means every statement is on the allow list.
export function checkMigration(sql) {
  const problems = [];
  const statements = splitSql(sql);
  if (statements.length === 0) return { problems: ['The file has no statements.'], statements };
  const added = new Set();
  for (const statement of statements) {
    const short = statement.slice(0, 70);
    let m;
    if ((m = statement.match(new RegExp(`^ALTER TABLE ${IDENT} (.+)$`, 'i')))) {
      const table = m[1].toLowerCase();
      if (!DDL_TABLES.includes(table)) { problems.push(`${short}: ALTER TABLE only on ${DDL_TABLES.join(', ')}.`); continue; }
      for (const clause of topLevelCommas(m[2])) {
        const add = clause.match(ADD_COLUMN);
        if (!add) problems.push(`${short}: only ADD COLUMN clauses are allowed, not "${clause.slice(0, 40)}".`);
        else added.add(`${table}.${add[1].toLowerCase()}`);
      }
    } else if ((m = statement.match(new RegExp(`^CREATE TABLE IF NOT EXISTS ${IDENT} \\(`, 'i')))) {
      const table = m[1].toLowerCase();
      if (PROTECTED.test(table)) problems.push(`${short}: the table name belongs to the account, settings or audit data.`);
      else if (FORBIDDEN_WORDS.test(statement) || /FOREIGN KEY\s*\([^)]*\)\s*REFERENCES\s+`?(users?|sessions?|settings?|admin)/i.test(statement)) problems.push(`${short}: the definition contains a word that is not allowed.`);
      else added.add(`${table}.*`);
    } else if (new RegExp(`^CREATE (?:UNIQUE )?INDEX ${IDENT} ON ${IDENT} \\(`, 'i').test(statement)) {
      const on = statement.match(new RegExp(`ON ${IDENT} \\(`, 'i'))[1].toLowerCase();
      if (PROTECTED.test(on)) problems.push(`${short}: indexes of account, settings or audit tables are not allowed.`);
      else if (FORBIDDEN_WORDS.test(statement)) problems.push(`${short}: not allowed.`);
    } else if ((m = statement.match(new RegExp(`^UPDATE ${IDENT} SET (.+?) WHERE (.+)$`, 'i')))) {
      const table = m[1].toLowerCase();
      if (FORBIDDEN_WORDS.test(m[2]) || FORBIDDEN_WORDS.test(m[3])) { problems.push(`${short}: the UPDATE contains a word that is not allowed.`); continue; }
      for (const assignment of topLevelCommas(m[2])) {
        const column = assignment.match(new RegExp(`^${IDENT}\\s*=`, 'i'))?.[1]?.toLowerCase();
        if (!column || !(added.has(`${table}.${column}`) || added.has(`${table}.*`))) problems.push(`${short}: UPDATE may only fill a column that this file adds (${column ?? '?'}).`);
      }
    } else {
      problems.push(`${short}: not an allowed statement (ALTER TABLE ... ADD COLUMN, CREATE TABLE IF NOT EXISTS, CREATE INDEX, UPDATE ... WHERE on a new column).`);
    }
  }
  return { problems, statements };
}

// The columns a file adds, "table.column" (a whole new table is "table.*")
export function addedColumns(statements) {
  const out = [];
  for (const statement of statements) {
    const alter = statement.match(new RegExp(`^ALTER TABLE ${IDENT} (.+)$`, 'i'));
    if (alter) for (const clause of topLevelCommas(alter[2])) { const a = clause.match(ADD_COLUMN); if (a) out.push(`${alter[1].toLowerCase()}.${a[1].toLowerCase()}`); }
    const create = statement.match(new RegExp(`^CREATE TABLE IF NOT EXISTS ${IDENT} \\(`, 'i'));
    if (create) out.push(`${create[1].toLowerCase()}.*`);
  }
  return out;
}

export function rollbackPathOf(file) {
  return file.replace(/\.sql$/i, '.rollback.sql');
}

// Runs the statements, skipping an ALTER whose columns are all there already and a CREATE
// TABLE IF NOT EXISTS (which skips itself). A migration is DDL, so MySQL commits each statement.
export async function runMigration(db, statements) {
  const done = [];
  for (const statement of statements) {
    const alter = statement.match(new RegExp(`^ALTER TABLE ${IDENT} (.+)$`, 'i'));
    if (alter) {
      const table = alter[1].toLowerCase();
      const have = (await db.columnsOf(table)).map((c) => c.toLowerCase());
      const clauses = topLevelCommas(alter[2]).filter((clause) => !have.includes(clause.match(ADD_COLUMN)[1].toLowerCase()));
      if (clauses.length === 0) { done.push({ statement: statement.slice(0, 70), result: 'already there' }); continue; }
      await db.execute(`ALTER TABLE \`${table}\` ${clauses.join(', ')}`, []);
      done.push({ statement: statement.slice(0, 70), result: `added ${clauses.length} column${clauses.length === 1 ? '' : 's'}` });
      continue;
    }
    await db.execute(statement, []);
    done.push({ statement: statement.slice(0, 70), result: 'ran' });
  }
  return done;
}
