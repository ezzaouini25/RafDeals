import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { errorKind } from '@/lib/safe-error';

// Vercel's CDN keeps each answer for 5 minutes (one cache entry per query string).
const CACHE_HEADERS = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' };

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const size = searchParams.get('size') || '';

    console.log('🔍 API: Fetching ad for size:', size);

    let query = 'SELECT id, name, ad_data, size, is_active FROM advertisements WHERE is_active = 1';
    const params: any[] = [];

    if (size) {
      query += ' AND size = ?';
      params.push(size);
    }

    query += ' ORDER BY RAND() LIMIT 1';

    console.log('📝 Query:', query);
    console.log('📝 Params:', params);

    const [rows] = await pool.execute(query, params);

    if ((rows as any[]).length === 0) {
      console.log('❌ API: No ad found for size:', size);
      return NextResponse.json({ success: false, ad: null }, { headers: CACHE_HEADERS });
    }

    const ad = (rows as any[])[0];
    console.log('✅ API: Ad found:', ad.name, 'Size:', ad.size);

    return NextResponse.json({ success: true, ad: ad }, { headers: CACHE_HEADERS });

  } catch (error) {
    console.error('❌ API Error:', errorKind(error));
    return NextResponse.json(
      { success: false, error: 'Failed to load the advertisement', ad: null },
      { status: 500 }
    );
  }
}