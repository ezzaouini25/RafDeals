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
    const { sponsorId, placement } = await request.json();

    if (!sponsorId) {
      return NextResponse.json(
        { error: 'Sponsor ID is required' },
        { status: 400 }
      );
    }

    await pool.execute(
      'UPDATE sponsors SET clicks = clicks + 1 WHERE id = ?',
      [sponsorId]
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error tracking click:', error);
    return NextResponse.json(
      { error: 'Failed to track click' },
      { status: 500 }
    );
  }
}