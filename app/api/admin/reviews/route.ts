import { NextRequest, NextResponse } from 'next/server';
import { audit } from '@/lib/audit';
import { errorKind } from '@/lib/safe-error';
import { requirePermission } from '@/lib/admin-guard';
import { dbGetCommentsTestimonials, dbUpdateCommentStatus, dbEditCommentTestimonial } from '@/lib/admin-db';
import { refreshModeration } from '@/lib/revalidate';

export async function GET() {
  try {
    const auth = await requirePermission('moderation.manage');
    if (!auth.ok) return auth.response;
    const reviews = await dbGetCommentsTestimonials('review');
    return NextResponse.json({ reviews });
  } catch (err: any) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await requirePermission('moderation.manage');
    if (!auth.ok) return auth.response;
    const { id, is_approved, ...data } = await req.json();
    if (!id) return NextResponse.json({ error: 'ID is required' }, { status: 400 });

    if (is_approved !== undefined) {
      await dbUpdateCommentStatus(Number(id), is_approved);
    }

    if (Object.keys(data).length > 0) {
      await dbEditCommentTestimonial(Number(id), data);
    }

    await audit(auth.user, is_approved === undefined ? 'edited' : is_approved ? 'approved' : 'unapproved', 'review', id);
    refreshModeration();
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Error updating a review:', errorKind(err));
    return NextResponse.json({ error: 'Failed to update review' }, { status: 400 });
  }
}

// NOTE: Reviews CANNOT be permanently deleted as per strict requirements!
