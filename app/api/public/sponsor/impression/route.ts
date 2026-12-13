import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { isBotUserAgent } from '@/lib/request-guard';

const MAX_IDS = 20;

// Takes {sponsorIds: number[]} (one entry per slot shown) or the single {sponsorId}.
export async function POST(request: NextRequest) {
  if (isBotUserAgent(request.headers.get('user-agent'))) {
    return new NextResponse(null, { status: 204 });
  }

  try {
    const body = await request.json();
    const ids: unknown[] = Array.isArray(body?.sponsorIds) ? body.sponsorIds : [body?.sponsorId];

    const valid = ids.every((id) => Number.isSafeInteger(id) && (id as number) > 0);
    if (!valid || ids.length === 0 || ids.length > MAX_IDS) {
      return NextResponse.json(
        { error: 'Sponsor ID is required' },
        { status: 400 }
      );
    }

    // A sponsor shown in two slots counts twice. Group by count: usually one query.
    const counts = new Map<number, number>();
    for (const id of ids as number[]) counts.set(id, (counts.get(id) ?? 0) + 1);
    const byCount = new Map<number, number[]>();
    for (const [id, count] of counts) byCount.set(count, [...(byCount.get(count) ?? []), id]);

    for (const [count, group] of byCount) {
      await pool.execute(
        `UPDATE sponsors SET impressions = impressions + ? WHERE id IN (${group.map(() => '?').join(', ')})`,
        [count, ...group]
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error tracking impression:', error);
    return NextResponse.json(
      { error: 'Failed to track impression' },
      { status: 500 }
    );
  }
}
