import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { requirePermission } from '@/lib/admin-guard';
import { audit } from '@/lib/audit';
import { CONTENT_TYPES, type ContentType } from '@/lib/content-review';
import { hasReviewColumns } from '@/lib/schema';
import { refreshArticles, refreshDeals, refreshOffers } from '@/lib/revalidate';

// The items editors created that wait for an owner or admin. Deleting one uses the delete
// handler of its type, which also removes its images.

const ACTIONS = ['approve', 'publish', 'reject'];

const reply = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET() {
  const auth = await requirePermission('content.publish');
  if (!auth.ok) return auth.response;

  try {
    const items: any[] = [];
    let ready = auth.user.rolesActive;
    for (const [type, table] of Object.entries(CONTENT_TYPES)) {
      if (!ready || !(await hasReviewColumns(pool, table))) {
        ready = false;
        break;
      }
      const [rows] = await pool.execute(
        `SELECT t.id, t.title, t.created_at, COALESCE(u.name, u.username) AS editor
         FROM ${table} t LEFT JOIN users u ON u.id = t.created_by
         WHERE t.review_status = 'pending' ORDER BY t.created_at ASC LIMIT 200`,
      );
      items.push(...(rows as any[]).map((row) => ({ ...row, type })));
    }
    items.sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at));
    return NextResponse.json({ ready, items: ready ? items : [] });
  } catch (error) {
    console.error('Error loading the review queue:', error);
    return reply('Failed to load the review queue', 500);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requirePermission('content.publish');
  if (!auth.ok) return auth.response;

  try {
    const { type, id, action, reason } = await request.json();
    if (!Object.hasOwn(CONTENT_TYPES, type) || !Number.isSafeInteger(id) || id < 1 || !ACTIONS.includes(action)) {
      return reply('Invalid request', 400);
    }
    const table = CONTENT_TYPES[type as ContentType];
    if (!auth.user.rolesActive || !(await hasReviewColumns(pool, table))) return reply('Run the migration first', 409);

    const note = typeof reason === 'string' ? reason.trim().slice(0, 500) : '';
    if (action === 'reject' && !note) return reply('Write a short reason for the editor.', 400);

    const [found] = await pool.execute(`SELECT title FROM ${table} WHERE id = ?`, [id]);
    const [status, text, publish] =
      action === 'reject' ? ['draft', note, ''] : ['approved', null, action === 'publish' ? ', is_active = 1' : ''];
    // Only an item that is still waiting: two reviewers cannot decide it twice
    const [result] = await pool.execute(
      `UPDATE ${table} SET review_status = ?, review_note = ?${publish} WHERE id = ? AND review_status = 'pending'`,
      [status, text, id],
    );
    if ((result as { affectedRows: number }).affectedRows === 0) return reply('This item is no longer waiting.', 409);

    const done = action === 'reject' ? 'rejected' : action === 'publish' ? 'approved and published' : 'approved';
    await audit(auth.user, done, type, id, (found as any[])[0]?.title);

    if (type === 'offer') refreshOffers();
    else if (type === 'deal') refreshDeals();
    else refreshArticles();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error reviewing an item:', error);
    return reply('Failed to save the review', 500);
  }
}
