import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { requirePermission } from '@/lib/admin-guard';
import { pageWindow } from '@/lib/paging';
import { audit } from '@/lib/audit';

export async function GET(request: NextRequest) {
  const auth = await requirePermission('contacts.manage');
  if (!auth.ok) return auth.response;

  try {
    const searchParams = request.nextUrl.searchParams;
    const search = searchParams.get('search') || '';
    const filter = searchParams.get('filter') || 'all';
    const { page, limit, offset } = pageWindow(searchParams, 15);

    let whereClause = 'WHERE 1=1';
    const params: any[] = [];

    if (search) {
      whereClause += ' AND (name LIKE ? OR email LIKE ? OR message LIKE ?)';
      const searchTerm = `%${search}%`;
      params.push(searchTerm, searchTerm, searchTerm);
    }

    if (filter === 'read') {
      whereClause += ' AND is_read = 1';
    } else if (filter === 'unread') {
      whereClause += ' AND is_read = 0';
    }

    const [contacts] = await pool.execute(
      `SELECT id, name, email, message, created_at, is_read 
       FROM contact_messages 
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT ${limit} OFFSET ${offset}`,
      params
    );

    const [totalResult] = await pool.execute(
      `SELECT COUNT(*) as total FROM contact_messages ${whereClause}`,
      params
    );

    const total = (totalResult as any[])[0]?.total || 0;
    const totalPages = Math.ceil(total / limit);

    return NextResponse.json({
      contacts,
      total,
      totalPages,
      page,
    });

  } catch (error) {
    console.error('Error fetching contacts:', error);
    return NextResponse.json(
      { error: 'Failed to fetch contacts' },
      { status: 500 }
    );
  }
}
// DELETE - one contact message, by id. The log keeps the number only, never the sender or text.
export async function DELETE(request: NextRequest) {
  const auth = await requirePermission('contacts.manage');
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json().catch(() => null);
    const id = body?.id;
    if (!Number.isSafeInteger(id) || id < 1) {
      return NextResponse.json({ error: 'Message ID is required' }, { status: 400 });
    }

    const [found] = await pool.execute('SELECT id FROM contact_messages WHERE id = ?', [id]);
    if ((found as any[]).length === 0) {
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    await pool.execute('DELETE FROM contact_messages WHERE id = ?', [id]);
    await audit(auth.user, 'deleted', 'contact message', id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting a contact message:', (error as { code?: string }).code ?? 'query failed');
    return NextResponse.json({ error: 'Failed to delete the message' }, { status: 500 });
  }
}
