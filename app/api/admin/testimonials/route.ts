import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { audit } from '@/lib/audit';
import { requirePermission } from '@/lib/admin-guard';
import { deleteProof } from '@/lib/proof-image';
import { refreshModeration } from '@/lib/revalidate';
import { pageWindow } from '@/lib/paging';

// ✅ GET - Fetch all testimonials
export async function GET(request: NextRequest) {
  const auth = await requirePermission('moderation.manage');
  if (!auth.ok) return auth.response;

  try {
    const searchParams = request.nextUrl.searchParams;
    const search = searchParams.get('search') || '';
    const { page, limit, offset } = pageWindow(searchParams, 20);

    let whereClause = "WHERE type = 'testimonial'";
    const params: any[] = [];

    if (search) {
      whereClause += ' AND (author_name LIKE ? OR author_email LIKE ? OR content LIKE ?)';
      const searchTerm = `%${search}%`;
      params.push(searchTerm, searchTerm, searchTerm);
    }

    const [items] = await pool.execute(
      `SELECT 
        id, type, author_name, gender, author_email, occupation,
        payout_amount, payout_type, image_path, content, rating,
        article_id, offer_id, is_approved, is_read, created_at
      FROM comments_testimonials
      ${whereClause}
      ORDER BY created_at DESC
      LIMIT ${limit} OFFSET ${offset}`,
      params
    );

    const [totalResult] = await pool.execute(
      `SELECT COUNT(*) as total FROM comments_testimonials ${whereClause}`,
      params
    );

    return NextResponse.json({
      items,
      total: (totalResult as any[])[0]?.total || 0,
      totalPages: Math.ceil(((totalResult as any[])[0]?.total || 0) / limit),
      page,
    });

  } catch (error) {
    console.error('Error fetching testimonials:', error);
    return NextResponse.json(
      { error: 'Failed to fetch testimonials' },
      { status: 500 }
    );
  }
}

// ✅ DELETE - Delete testimonial and its image
export async function DELETE(request: NextRequest) {
  const auth = await requirePermission('moderation.manage');
  if (!auth.ok) return auth.response;

  try {
    const { id } = await request.json();

    if (!id) {
      return NextResponse.json(
        { error: 'Testimonial ID is required' },
        { status: 400 }
      );
    }

    // STEP 1: Get the testimonial data before deleting
    const [rows] = await pool.execute(
      'SELECT image_path FROM comments_testimonials WHERE id = ? AND type = "testimonial"',
      [id]
    );

    const testimonials = rows as any[];
    if (testimonials.length === 0) {
      return NextResponse.json(
        { error: 'Testimonial not found' },
        { status: 404 }
      );
    }

    const testimonial = testimonials[0];
    const imagePath = testimonial.image_path;

    // STEP 2: Delete the testimonial from database
    await pool.execute('DELETE FROM comments_testimonials WHERE id = ?', [id]);

    // STEP 3: Delete the image from Vercel Blob
    const imageDeleted = imagePath ? await deleteProof(imagePath) : false;

    await audit(auth.user, 'deleted', 'testimonial', id);
    refreshModeration();
    return NextResponse.json({
      success: true,
      message: imagePath ? 'Testimonial and image deleted successfully' : 'Testimonial deleted successfully',
      imageDeleted,
    });

  } catch (error) {
    console.error('Error deleting testimonial:', error);
    return NextResponse.json(
      { error: 'Failed to delete testimonial' },
      { status: 500 }
    );
  }
}