// What docs/migrations/2026-12-roles-audit-stats.sql adds besides the user columns, so that
// everything using it works the same before the migration has been run. (The user columns
// are recognised from the user row itself, see lib/admin-guard.ts.)

export type ContentTable = 'offers' | 'deals' | 'articles';

// The caller's database pool
interface Db {
  execute(sql: string): Promise<unknown>;
}

const REVIEW_COLUMNS = ['created_by', 'review_status', 'review_note'];

// One answer per server instance
let found: Promise<Set<string>> | null = null;

async function columns(db: Db): Promise<Set<string>> {
  const [rows] = (await db.execute(
    `SELECT TABLE_NAME AS table_name, COLUMN_NAME AS column_name FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('offers', 'deals', 'articles', 'admin_audit_log')`,
  )) as [Array<{ table_name?: string; column_name?: string }>];
  return new Set(rows.map((row) => `${row.table_name}.${row.column_name}`.toLowerCase()));
}

// Throws when the database cannot be asked. The failure is not remembered.
async function existing(db: Db): Promise<Set<string>> {
  try {
    found ??= columns(db);
    return await found;
  } catch (error) {
    found = null;
    throw error;
  }
}

export async function hasReviewColumns(db: Db, table: ContentTable): Promise<boolean> {
  const all = await existing(db);
  return REVIEW_COLUMNS.every((column) => all.has(`${table}.${column}`));
}

export async function hasAuditLog(db: Db): Promise<boolean> {
  return (await existing(db)).has('admin_audit_log.action');
}
