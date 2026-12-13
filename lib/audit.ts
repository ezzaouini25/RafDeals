// The activity log: who did what and when. Never a password, a token, an email address or
// the body of a post, only a name or title. A failure here never breaks the action itself.
import pool from '@/lib/db';
import { hasAuditLog } from './schema';

export interface Who {
  id: number | null;
  role?: string | null;
  username?: string | null;
}

export async function audit(
  who: Who | null,
  action: string,
  entityType: string | null = null,
  entityId: unknown = null,
  summary: unknown = null,
): Promise<void> {
  try {
    if (!(await hasAuditLog(pool))) return;
    const id = Number(entityId);
    await pool.execute(
      `INSERT INTO admin_audit_log (user_id, username, role, action, entity_type, entity_id, summary)
       VALUES (?, COALESCE(?, (SELECT username FROM users WHERE id = ?), ''), ?, ?, ?, ?, ?)`,
      [
        who?.id ?? null,
        who?.username ?? null,
        who?.id ?? null,
        who?.role ?? '',
        action,
        entityType,
        Number.isSafeInteger(id) && id > 0 ? id : null,
        summary === null || summary === undefined || summary === '' ? null : String(summary).slice(0, 200),
      ],
    );
  } catch (error) {
    console.warn('The activity log was not written:', (error as { code?: string }).code ?? 'query failed');
  }
}

// "published" or "unpublished" when an edit switched the item, otherwise "edited".
// Takes the SET list of the UPDATE and the item as it was.
export function editAction(before: { is_active?: unknown }, updates: string[], values: unknown[]): string {
  const at = updates.indexOf('is_active = ?');
  if (at < 0 || Number(values[at]) === Number(before.is_active ?? 0)) return 'edited';
  return Number(values[at]) ? 'published' : 'unpublished';
}

// "comment", "testimonial" or "review": the kind of a member entry, read before it changes
export async function memberKind(id: unknown): Promise<string> {
  try {
    const [rows] = await pool.execute('SELECT type FROM comments_testimonials WHERE id = ?', [Number(id) || 0]);
    return (rows as any[])[0]?.type || 'comment';
  } catch {
    return 'comment';
  }
}
