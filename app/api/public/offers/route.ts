import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { notEnded } from '@/lib/item-fields';

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const country = searchParams.get('country') || '';
    const category = searchParams.get('category') || '';
    const sort = searchParams.get('sort') || 'newest';

    let whereClause = `WHERE o.is_active = 1${await notEnded(pool, 'offers', 'o')}`;
    const params: any[] = [];

    // ✅ Filter by Country
    if (country && country !== 'all') {
      whereClause += ' AND (o.country LIKE ? OR o.country = ?)';
      params.push(`%${country}%`, country);
    }

    // ✅ Filter by Category
    if (category && category !== 'all') {
      whereClause += ' AND c.slug = ?';
      params.push(category);
    }

    // ✅ Sort (Newest / Oldest)
    let orderBy = 'ORDER BY o.created_at DESC';
    if (sort === 'oldest') {
      orderBy = 'ORDER BY o.created_at ASC';
    }

    const [rows] = await pool.execute(
      `SELECT 
        o.id, o.title, o.slug, o.cover_image, o.offer_link, o.payout_amount, o.pay_name,
        o.brand_name, o.country, o.rating, o.withdraw_method, o.verified_date, o.meta_title,
        o.meta_description, o.meta_keywords, o.is_active, o.is_boosted, o.views, o.clicks,
        o.created_at, o.updated_at, o.author_id,
        au.name as author_name,
        c.id as category_id,
        c.name as category_name,
        c.slug as category_slug
       FROM offers o
       LEFT JOIN authors au ON o.author_id = au.id
       LEFT JOIN categories c ON o.category_id = c.id
       ${whereClause}
       ${orderBy}
       LIMIT 50`,
      params
    );

    return NextResponse.json(
      { offers: rows },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } }
    );
  } catch (error) {
    console.error('Error fetching offers:', error);
    return NextResponse.json({ error: 'Failed to fetch offers' }, { status: 500 });
  }
}