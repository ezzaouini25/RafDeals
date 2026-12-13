import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { SPONSOR_SIZES } from '@/lib/ad-sizes';

// The sizes a placement can show. Sponsors have no placement column: the size says where
// a banner goes. An unknown placement has no sizes.
function placementSizes(placement: string): string[] {
  if (placement === 'popup') return ['popup'];
  if (!Object.hasOwn(SPONSOR_SIZES, placement)) return [];
  return Object.values(SPONSOR_SIZES[placement as keyof typeof SPONSOR_SIZES]);
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const placement = searchParams.get('placement');
    const size = searchParams.get('size') || '';
    const all = searchParams.get('all') === 'true';

    console.log('🔍 Fetching sponsors:', { placement, size, all });

    let sizeCondition = '';
    const params: any[] = [];

    if (size) {
      sizeCondition = 'AND size = ?';
      params.push(size);
    }

    if (placement) {
      const sizes = placementSizes(placement);
      if (sizes.length === 0) {
        return NextResponse.json(all ? { sponsors: [] } : { sponsor: null });
      }
      sizeCondition += ` AND size IN (${sizes.map(() => '?').join(',')})`;
      params.push(...sizes);
    }

    // If all=true, fetch ALL active sponsors with this size
    if (all) {
      const [rows] = await pool.execute(
        `SELECT 
          id, name, size, code, is_active, is_boosted, impressions, clicks
         FROM sponsors 
         WHERE is_active = 1
         ${sizeCondition}
         ORDER BY 
           is_boosted DESC,
           impressions ASC`,
        params
      );

      const sponsors = (rows as any[]) || [];
      console.log(`✅ Found ${sponsors.length} sponsors for size: ${size}`);

      return NextResponse.json({ sponsors });
    }

    // Otherwise, return single sponsor (fallback)
    const [rows] = await pool.execute(
      `SELECT 
        id, name, size, code, is_active, is_boosted, impressions, clicks
       FROM sponsors 
       WHERE is_active = 1
       ${sizeCondition}
       ORDER BY 
         is_boosted DESC,
         impressions ASC,
         RAND()
       LIMIT 1`,
      params
    );

    const sponsor = (rows as any[])[0] || null;

    if (sponsor) {
      console.log('✅ Sponsor found:', sponsor.name, sponsor.size);
    } else {
      console.log('❌ No sponsor for size:', size);
    }

    return NextResponse.json({ sponsor });
  } catch (error) {
    console.error('Error fetching sponsors:', error);
    return NextResponse.json(
      { error: 'Failed to fetch sponsors' },
      { status: 500 }
    );
  }
}