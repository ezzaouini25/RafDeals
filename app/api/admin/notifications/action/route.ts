import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { audit } from '@/lib/audit';
import { requirePermission } from '@/lib/admin-guard';
import { deleteProof } from '@/lib/proof-image';
import { refreshModeration } from '@/lib/revalidate';

export async function POST(request: NextRequest) {
  const auth = await requirePermission('moderation.manage');
  if (!auth.ok) return auth.response;

  try {
    const { type, id, action } = await request.json();

    let tableName = '';
    switch (type) {
      case 'comment':
      case 'testimonial':
      case 'review':
        tableName = 'comments_testimonials';
        break;
      case 'contact':
        tableName = 'contact_messages';
        break;
      default:
        return NextResponse.json({ error: 'Invalid type' }, { status: 400 });
    }

    if (action === 'delete') {
      const [rows] =
        tableName === 'comments_testimonials'
          ? await pool.execute('SELECT image_path FROM comments_testimonials WHERE id = ?', [id])
          : [[]];
      await pool.execute(`DELETE FROM ${tableName} WHERE id = ?`, [id]);
      const proof = (rows as { image_path?: string | null }[])[0]?.image_path;
      if (proof) await deleteProof(proof);
    } else if (action === 'approve') {
      await pool.execute(`UPDATE ${tableName} SET is_approved = 1 WHERE id = ?`, [id]);
    } else if (action === 'disapprove') {
      await pool.execute(`UPDATE ${tableName} SET is_approved = 0 WHERE id = ?`, [id]);
    }

    await audit(auth.user, action === 'delete' ? 'deleted' : action === 'approve' ? 'approved' : 'unapproved', type, id);
    if (tableName === 'comments_testimonials') refreshModeration();
    return NextResponse.json({ success: true });

  } catch (error) {
    console.error('Action error:', error);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}