import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { requirePermission } from '@/lib/admin-guard';
import { hasAuditLog } from '@/lib/schema';

// Who did what and when, newest first (see lib/audit.ts for what a row holds)

const PAGE_SIZE = 30;
const WINDOWS = [7, 30, 90, 365];

const wholeNumber = (value: string | null, fallback: number, max: number) => {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number >= 1 ? Math.min(number, max) : fallback;
};

export async function GET(request: NextRequest) {
  const auth = await requirePermission('activity.read');
  if (!auth.ok) return auth.response;

  try {
    if (!auth.user.rolesActive || !(await hasAuditLog(pool))) return NextResponse.json({ ready: false });

    const search = request.nextUrl.searchParams;
    const asked = Number(search.get('days'));
    const days = WINDOWS.includes(asked) ? asked : 90;
    const page = wholeNumber(search.get('page'), 1, 100_000);
    const userId = wholeNumber(search.get('user'), 0, Number.MAX_SAFE_INTEGER);
    const action = (search.get('action') || '').slice(0, 40);

    // days is one of WINDOWS and the paging values are whole numbers: safe in the SQL text
    let where = `WHERE created_at >= NOW() - INTERVAL ${days} DAY`;
    const params: (string | number)[] = [];
    if (userId) {
      where += ' AND user_id = ?';
      params.push(userId);
    }
    if (action) {
      where += ' AND action = ?';
      params.push(action);
    }

    const [rows] = await pool.execute(
      `SELECT id, user_id, username, role, action, entity_type, entity_id, summary, created_at
       FROM admin_audit_log ${where} ORDER BY id DESC LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
      params,
    );
    const [count] = await pool.execute(`SELECT COUNT(*) AS total FROM admin_audit_log ${where}`, params);
    const [people] = await pool.execute(
      `SELECT user_id AS id, MAX(username) AS username FROM admin_audit_log
       WHERE user_id IS NOT NULL AND created_at >= NOW() - INTERVAL ${days} DAY GROUP BY user_id ORDER BY username`,
    );
    const [actions] = await pool.execute(
      `SELECT DISTINCT action FROM admin_audit_log WHERE created_at >= NOW() - INTERVAL ${days} DAY ORDER BY action`,
    );
    const total = Number((count as any[])[0]?.total ?? 0);

    return NextResponse.json({
      ready: true,
      rows,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      days,
      users: people,
      actions: (actions as any[]).map((row) => row.action),
    });
  } catch (error) {
    console.error('Error loading the activity log:', error);
    return NextResponse.json({ error: 'Failed to load the activity log' }, { status: 500 });
  }
}
