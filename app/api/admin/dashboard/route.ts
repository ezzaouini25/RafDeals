import { NextRequest, NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import pool from '@/lib/db';
import { requirePermission } from '@/lib/admin-guard';
import { ownItems } from '@/lib/content-review';
import { loadNumbers, loadWaiting } from '@/lib/dashboard-data';

const RANGES: Record<string, number> = { '7d': 7, '14d': 14, '30d': 30, '60d': 60, '90d': 90 };

// Kept for about a minute. Adding, changing or deleting an offer, deal or article also
// drops it (the "categories" tag, see lib/revalidate.ts). The minute is part of the key so
// that a visit after a quiet hour never shows the numbers of an hour ago.
function cachedNumbers(days: number) {
  const minute = Math.floor(Date.now() / 60_000);
  return unstable_cache(() => loadNumbers(pool, days), ['admin-dashboard', String(days), String(minute)], {
    revalidate: 60,
    tags: ['categories'],
  })();
}

export async function GET(request: NextRequest) {
  const auth = await requirePermission('dashboard.own');
  if (!auth.ok) return auth.response;

  try {
    // An editor sees only their own items, none of the site-wide numbers
    if (!auth.user.can('dashboard.full')) {
      return NextResponse.json({ ownOnly: true, items: await ownItems(pool, auth.user.id) });
    }

    const days = RANGES[request.nextUrl.searchParams.get('filter') ?? ''] ?? 7;
    const numbers = await cachedNumbers(days);
    return NextResponse.json({ ...numbers, ...(await loadWaiting(pool, auth.user)) });
  } catch (error) {
    console.error('Dashboard API error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch dashboard data' },
      { status: 500 }
    );
  }
}
