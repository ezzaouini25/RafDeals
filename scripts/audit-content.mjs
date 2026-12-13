// Reads the content of the database and writes a report. It never changes anything.
//
//   node --env-file=.env.local scripts/audit-content.mjs
//   node --env-file=.env.local scripts/audit-content.mjs --schema     (which columns and tables exist)
//   node --env-file=.env.local scripts/audit-content.mjs --snapshot   (also saves the full rows to backups/, which git ignores)
//
// Writes reports/content-audit.md and reports/content-audit.csv. Every statement goes through
// selectOnly(), which refuses anything that is not one SELECT.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { analyse, toCsv, toMarkdown } from './lib/content-audit.mjs';

export const MAX_ROWS = 500;
const TABLES = { offers: 'offers', deals: 'deals', articles: 'articles', categories: 'categories', legalPages: 'legal_pages' };

// One SELECT and nothing else
export function selectOnly(sql) {
  const text = String(sql).trim().replace(/;\s*$/, '');
  if (!/^SELECT\s/i.test(text)) throw new Error('The audit only runs SELECT statements.');
  if (text.includes(';')) throw new Error('The audit runs one statement at a time.');
  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|REPLACE|GRANT|CALL|LOAD|INTO\s+(OUTFILE|DUMPFILE))\b/i.test(text.replace(/'[^']*'/g, "''"))) {
    throw new Error('The audit only runs SELECT statements.');
  }
  return text;
}

export async function run(deps = {}) {
  const {
    connect = async () => (await import('./lib/db-connect.mjs')).connect({ readOnly: true }),
    out = (line) => console.log(line),
    root = process.cwd(),
    date = new Date().toISOString().slice(0, 10),
    schema = false,
    snapshot = false,
  } = deps;
  const db = await connect();
  const select = async (sql, params = []) => (await db.execute(selectOnly(sql), params))[0];
  try {
    if (schema) {
      const rows = await select(
        'SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, ORDINAL_POSITION',
      );
      const byTable = {};
      for (const r of rows) (byTable[r.t ?? r.TABLE_NAME] ??= []).push(r.c ?? r.COLUMN_NAME);
      for (const [table, columns] of Object.entries(byTable)) out(`${table}: ${columns.join(', ')}`);
      return { schema: byTable };
    }
    const data = {};
    const limits = { maxRows: MAX_ROWS, rows: {} };
    for (const [key, table] of Object.entries(TABLES)) {
      data[key] = await select(`SELECT * FROM \`${table}\` ORDER BY id ASC LIMIT ${MAX_ROWS}`);
      limits.rows[table] = data[key].length;
    }
    if (snapshot) {
      // the five content tables as they are now, to read the full texts and as one more copy
      fs.mkdirSync(path.join(root, 'backups'), { recursive: true });
      fs.writeFileSync(path.join(root, 'backups', `content-snapshot-${date}.json`), JSON.stringify(data));
      out(`Full rows saved to backups/content-snapshot-${date}.json`);
    }
    const result = analyse(data);
    fs.mkdirSync(path.join(root, 'reports'), { recursive: true });
    fs.writeFileSync(path.join(root, 'reports', 'content-audit.md'), toMarkdown(result, { date, limits }));
    fs.writeFileSync(path.join(root, 'reports', 'content-audit.csv'), toCsv(result));
    out(`Read ${Object.entries(limits.rows).map(([t, n]) => `${n} ${t}`).join(', ')}.`);
    for (const priority of [1, 2, 3]) out(`Priority ${priority}: ${result.findings.filter((f) => f.priority === priority).length} problems`);
    out('Written: reports/content-audit.md, reports/content-audit.csv');
    return result;
  } finally {
    await db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { safeMessage } = await import('./lib/db-connect.mjs');
  try {
    await run({ schema: process.argv.includes('--schema'), snapshot: process.argv.includes('--snapshot') });
  } catch (error) {
    console.error(`STOPPED: ${safeMessage(error)}`);
    process.exitCode = 1;
  }
}
