import { ITEM_FIELDS } from './item-terms';

// The columns of docs/migrations/2026-12-offer-deal-fields.sql. Everything that uses them
// asks here first, so the site works the same before the migration has been run.

export type ItemTable = 'offers' | 'deals';

// The caller's database pool
interface Db {
  execute(sql: string, params?: string[]): Promise<unknown>;
}

// One answer per server instance
let found: Promise<Set<string>> | null = null;

async function tablesWithFields(db: Db): Promise<Set<string>> {
  const [rows] = (await db.execute(
    `SELECT TABLE_NAME AS table_name, COLUMN_NAME AS column_name FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('offers', 'deals')
       AND COLUMN_NAME IN (${ITEM_FIELDS.map(() => '?').join(', ')})`,
    [...ITEM_FIELDS],
  )) as [Array<{ table_name?: string; column_name?: string }>];
  const count = new Map<string, number>();
  for (const row of rows) {
    const table = String(row.table_name ?? '').toLowerCase();
    count.set(table, (count.get(table) ?? 0) + 1);
  }
  return new Set([...count].filter(([, n]) => n >= ITEM_FIELDS.length).map(([table]) => table));
}

export async function hasItemFields(db: Db, table: ItemTable): Promise<boolean> {
  try {
    found ??= tablesWithFields(db);
    return (await found).has(table);
  } catch (error) {
    // Not remembered: the next request asks again. Until then, behave as without the columns.
    found = null;
    console.warn('Could not check the offer and deal columns:', (error as { code?: string }).code ?? 'query failed');
    return false;
  }
}

// Added to the WHERE of lists and the sitemap: leaves out items whose end date has passed.
export async function notEnded(db: Db, table: ItemTable, alias: string = table): Promise<string> {
  if (!(await hasItemFields(db, table))) return '';
  return ` AND (${alias}.expires_at IS NULL OR ${alias}.expires_at >= CURDATE())`;
}
