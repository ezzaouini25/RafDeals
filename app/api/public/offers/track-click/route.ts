import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { clientIp } from '@/lib/client-ip';
import { createRateLimiter, isBotUserAgent } from '@/lib/request-guard';

// Same limit as the view beacon: 30 requests per address per minute, per server instance.
const allow = createRateLimiter(30, 60_000);

export async function POST(request: NextRequest) {
  if (isBotUserAgent(request.headers.get('user-agent'))) return new NextResponse(null, { status: 204 });
  if (!allow(clientIp(request.headers))) return new NextResponse(null, { status: 429 });

  try {
    const { slug, id } = await request.json();

    if (!slug) {
      return NextResponse.json(
        { error: 'Slug is required' },
        { status: 400 }
      );
    }

    const notFound = () =>
      NextResponse.json(
        { error: 'Offer not found' },
        { status: 404 }
      );

    // ============================================================
    // 1. OFFER ID: sent by the page. Pages cached before this
    //    change send only the slug, so look it up for them.
    // ============================================================
    let offerId: number | null = Number.isSafeInteger(id) && id > 0 ? id : null;
    if (offerId === null) {
      const [rows] = await pool.execute(
        'SELECT id FROM offers WHERE slug = ?',
        [slug]
      );
      offerId = (rows as any[])[0]?.id ?? null;
      if (offerId === null) return notFound();
    }

    // ============================================================
    // 2. UPDATE CLICKS IN OFFERS TABLE
    // ============================================================
    const [updated] = await pool.execute(
      'UPDATE offers SET clicks = clicks + 1, updated_at = updated_at WHERE id = ?',
      [offerId]
    );
    if ((updated as { affectedRows: number }).affectedRows === 0) return notFound();

    // ============================================================
    // 3. INSERT OR UPDATE ANALYTICS
    //    Check if record exists for today
    //    If yes: update clicks + 1
    //    If no: insert new record with clicks = 1
    // ============================================================
    await pool.execute(
      `INSERT INTO analytics (content_id, type, views, clicks, date)
       VALUES (?, 'offer', 0, 1, CURDATE())
       ON DUPLICATE KEY UPDATE clicks = clicks + 1`,
      [offerId]
    );

    return NextResponse.json({ 
      success: true,
      message: 'Click tracked successfully'
    });
  } catch (error) {
    console.error('Error tracking offer click:', error);
    return NextResponse.json(
      { error: 'Failed to track click' },
      { status: 500 }
    );
  }
}