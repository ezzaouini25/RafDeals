import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { audit, memberKind } from '@/lib/audit';
import { requirePermission } from '@/lib/admin-guard';
import { deleteProof } from '@/lib/proof-image';
import { refreshModeration } from '@/lib/revalidate';

export async function POST(request: NextRequest) {
  const auth = await requirePermission('moderation.manage');
  if (!auth.ok) return auth.response;

  try {
    const { id, action } = await request.json();

    if (!id || !action) {
      return NextResponse.json(
        { error: 'ID and action are required' },
        { status: 400 }
      );
    }

    const kind = await memberKind(id);
    if (action === 'delete') {
      const [rows] = await pool.execute(
        'SELECT image_path FROM comments_testimonials WHERE id = ?',
        [id]
      );

      const items = rows as any[];
      let imagePath = null;
      if (items.length > 0) {
        imagePath = items[0].image_path;
      }

      await pool.execute('DELETE FROM comments_testimonials WHERE id = ?', [id]);

      if (imagePath) await deleteProof(imagePath);

      await audit(auth.user, 'deleted', kind, id);
      refreshModeration();
      return NextResponse.json({
        success: true,
        message: imagePath ? 'Item and image deleted successfully' : 'Item deleted successfully',
      });
    }

    if (action === 'approve') {
      await pool.execute(
        'UPDATE comments_testimonials SET is_approved = 1 WHERE id = ?',
        [id]
      );
      await audit(auth.user, 'approved', kind, id);
      refreshModeration();
      return NextResponse.json({ success: true });
    }

    if (action === 'disapprove') {
      await pool.execute(
        'UPDATE comments_testimonials SET is_approved = 0 WHERE id = ?',
        [id]
      );
      await audit(auth.user, 'unapproved', kind, id);
      refreshModeration();
      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { error: 'Invalid action' },
      { status: 400 }
    );

  } catch (error) {
    console.error('Error performing action:', error);
    return NextResponse.json(
      { error: 'Failed to perform action' },
      { status: 500 }
    );
  }
}