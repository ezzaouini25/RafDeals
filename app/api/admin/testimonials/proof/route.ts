import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { audit } from '@/lib/audit';
import { requirePermission } from '@/lib/admin-guard';
import { deleteProof } from '@/lib/proof-image';
import { refreshModeration } from '@/lib/revalidate';

const reply = (error: string, status: number) => NextResponse.json({ error }, { status });

// Delete the payment proof image of one testimonial and forget its address. The
// testimonial itself stays.
export async function DELETE(request: NextRequest) {
  const auth = await requirePermission('moderation.manage');
  if (!auth.ok) return auth.response;

  try {
    const { id } = await request.json();
    if (!Number.isSafeInteger(id) || id < 1) return reply('Testimonial ID is required', 400);

    const [rows] = await pool.execute(
      "SELECT image_path FROM comments_testimonials WHERE id = ? AND type = 'testimonial'",
      [id],
    );
    const stored = (rows as any[])[0]?.image_path;
    if (!stored) return reply('This testimonial has no proof image', 404);

    // The address is kept when the file could not be removed, so it can be tried again
    if (!(await deleteProof(stored))) return reply('The file could not be deleted. Nothing was changed.', 502);

    await pool.execute('UPDATE comments_testimonials SET image_path = NULL WHERE id = ?', [id]);
    await audit(auth.user, 'proof image deleted', 'testimonial', id);
    refreshModeration();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting a proof image:', (error as { code?: string }).code ?? (error as Error).name);
    return reply('Failed to delete the proof image', 500);
  }
}
