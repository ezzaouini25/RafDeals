import { NextRequest, NextResponse } from 'next/server';
import { list } from '@vercel/blob';
import { requirePermission } from '@/lib/admin-guard';

// The folders the content screens browse. Others, such as the payment proof images
// of testimonials, are not listed.
const FOLDERS = ['articles', 'deals', 'legal-pages', 'offers'];

export async function GET(request: NextRequest) {
  const auth = await requirePermission('media.upload');
  if (!auth.ok) return auth.response;

  try {
    const searchParams = request.nextUrl.searchParams;
    const folder = searchParams.get('folder') || 'articles';
    if (!FOLDERS.includes(folder)) {
      return NextResponse.json({ error: 'Unknown folder.' }, { status: 400 });
    }

    // ✅ List blobs under uploads/{folder}/
    const { blobs } = await list({
      prefix: `uploads/${folder}/`,
      limit: 1000,
    });

    // Filter to images, build local-looking paths, newest first
    const images = blobs
      .filter(b => /\.(jpg|jpeg|png|webp|gif)$/i.test(b.pathname))
      .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime())
      .map(b => {
        // b.pathname is like "uploads/articles/offer_123.webp"
        // Strip the leading "uploads/" so we can reconstruct /uploads/...
        return `/${b.pathname}`;
      });

    return NextResponse.json({ images });
  } catch (error) {
    console.error('Error listing images:', error);
    return NextResponse.json({ images: [] });
  }
}