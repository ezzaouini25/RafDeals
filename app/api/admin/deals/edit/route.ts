import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { deleteImage } from '@/lib/upload';
import { audit, editAction } from '@/lib/audit';
import { requirePermission } from '@/lib/admin-guard';
import { applyReviewRules, mayEdit } from '@/lib/content-review';
import { refreshDeals } from '@/lib/revalidate';
import { hasItemFields } from '@/lib/item-fields';
import { readItemFields, type ItemField } from '@/lib/item-terms';
import { hasGuideFields, hasRewardFields, readRewardFields, type RewardField } from '@/lib/reward-fields';
import { readGuideFields } from '@/lib/item-guide';

// ============================================================
// GET - Fetch single deal by ID (for edit page)
// ============================================================
export async function GET(request: NextRequest) {
  const auth = await requirePermission('content.read');
  if (!auth.ok) return auth.response;

  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Deal ID is required' }, { status: 400 });
    }

    // d.* already includes pay_name + brand_name once the columns exist
    const [rows] = await pool.execute(
      `SELECT 
        d.*,
        c.id AS category_id,
        c.name AS category_name,
        c.slug AS category_slug,
        au.id AS author_id,
        au.name AS author_name,
        au.picture AS author_picture
      FROM deals d
      LEFT JOIN categories c ON d.category_id = c.id
      LEFT JOIN authors au ON d.author_id = au.id
      WHERE d.id = ?`,
      [id]
    );

    const deal = (rows as any[])[0];

    if (!deal) {
      return NextResponse.json({ error: 'Deal not found' }, { status: 404 });
    }

    return NextResponse.json({ deal });
  } catch (error) {
    console.error('Error fetching deal:', error);
    return NextResponse.json({ error: 'Failed to fetch deal' }, { status: 500 });
  }
}

// ============================================================
// PUT - Update deal
// ============================================================
export async function PUT(request: NextRequest) {
  const auth = await requirePermission('content.edit_own_draft');
  if (!auth.ok) return auth.response;

  try {
    const formData = await request.formData();

    const id = parseInt(formData.get('id') as string);

    if (isNaN(id)) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    const [rows] = await pool.execute('SELECT * FROM deals WHERE id = ?', [id]);
    const currentDeal = (rows as any[])[0];

    if (!currentDeal) {
      return NextResponse.json({ error: 'Deal not found' }, { status: 404 });
    }
    if (!mayEdit(auth.user, currentDeal)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const updates: string[] = [];
    const values: any[] = [];

    const title = formData.get('title');
    const slug = formData.get('slug');
    const content = formData.get('content');
    const offer_link = formData.get('offer_link');
    const category_id = formData.get('category_id');
    const author_id = formData.get('author_id');
    const payout_amount = formData.get('payout_amount');
    const pay_name = formData.get('pay_name');       // ✅ NEW
    const brand_name = formData.get('brand_name');   // ✅ NEW
    const rating = formData.get('rating');
    const withdraw_method = formData.get('withdraw_method');
    const country = formData.get('country');
    const verified_date = formData.get('verified_date');
    const meta_title = formData.get('meta_title');
    const meta_description = formData.get('meta_description');
    const meta_keywords = formData.get('meta_keywords');
    const is_active = formData.get('is_active');
    const is_boosted = formData.get('is_boosted');
    const cover_image = (formData.get('cover_image') as string) || null;
    const remove_image = formData.get('remove_image') === 'true';

    if (title !== null && title !== '') {
      updates.push('title = ?');
      values.push(title);
    }
    if (slug !== null && slug !== '') {
      updates.push('slug = ?');
      values.push(slug);
    }
    if (content !== null && content !== '') {
      updates.push('content = ?');
      values.push(content);
    }
    if (offer_link !== null && offer_link !== '') {
      updates.push('offer_link = ?');
      values.push(offer_link);
    }
    if (category_id !== null) {
      updates.push('category_id = ?');
      values.push(parseInt(category_id as string) || null);
    }
    if (author_id !== null) {
      updates.push('author_id = ?');
      values.push(parseInt(author_id as string) || null);
    }
    if (payout_amount !== null) {
      updates.push('payout_amount = ?');
      values.push(payout_amount);
    }
    // ✅ pay_name — empty string clears to NULL
    if (pay_name !== null) {
      updates.push('pay_name = ?');
      values.push(pay_name === '' ? null : pay_name);
    }
    // ✅ brand_name — empty string clears to NULL
    if (brand_name !== null) {
      updates.push('brand_name = ?');
      values.push(brand_name === '' ? null : brand_name);
    }
    if (rating !== null && rating !== '') {
      updates.push('rating = ?');
      values.push(parseFloat(rating as string));
    }
    if (withdraw_method !== null) {
      updates.push('withdraw_method = ?');
      values.push(withdraw_method);
    }
    if (country !== null) {
      updates.push('country = ?');
      values.push(country);
    }
    if (verified_date !== null && verified_date !== '') {
      updates.push('verified_date = ?');
      values.push(verified_date);
    }
    if (meta_title !== null) {
      updates.push('meta_title = ?');
      values.push(meta_title);
    }
    if (meta_description !== null) {
      updates.push('meta_description = ?');
      values.push(meta_description);
    }
    if (meta_keywords !== null) {
      updates.push('meta_keywords = ?');
      values.push(meta_keywords);
    }

    if (is_active !== null) {
      updates.push('is_active = ?');
      values.push(is_active === 'true' || is_active === '1' ? 1 : 0);
    }

    if (is_boosted !== null) {
      updates.push('is_boosted = ?');
      values.push(is_boosted === 'true' || is_boosted === '1' ? 1 : 0);
    }

    if (await hasItemFields(pool, 'deals')) {
      const read = readItemFields(formData);
      if (read.error !== undefined) {
        return NextResponse.json({ error: read.error }, { status: 400 });
      }
      // names come from the fixed list in lib/item-terms.ts
      for (const [name, value] of read.values) {
        updates.push(`${name} = ?`);
        values.push(value);
      }
    }

    if (await hasRewardFields(pool, 'deals')) {
      const read = readRewardFields(formData, 'deals');
      if (read.error !== undefined) {
        return NextResponse.json({ error: read.error }, { status: 400 });
      }
      // names come from the fixed list in lib/reward-fields.ts
      for (const [name, value] of read.values) {
        updates.push(`${name} = ?`);
        values.push(value);
      }
    }

    if (await hasGuideFields(pool, 'deals')) {
      const read = readGuideFields(formData);
      if (read.error !== undefined) {
        return NextResponse.json({ error: read.error }, { status: 400 });
      }
      // names come from the fixed list in lib/item-guide.ts
      for (const [name, value] of read.values) {
        updates.push(`${name} = ?`);
        values.push(value);
      }
    }

    let finalCoverImage = currentDeal.cover_image;

    if (remove_image && finalCoverImage) {
      await deleteImage(finalCoverImage);
      finalCoverImage = null;
      updates.push('cover_image = ?');
      values.push(null);
    }

    if (cover_image && !remove_image) {
      if (finalCoverImage && finalCoverImage !== cover_image) {
        await deleteImage(finalCoverImage);
      }
      finalCoverImage = cover_image;
      updates.push('cover_image = ?');
      values.push(cover_image);
    }

    await applyReviewRules(pool, auth.user, 'deals', updates, values);

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
    }

    values.push(id);

    await pool.execute(
      `UPDATE deals SET ${updates.join(', ')} WHERE id = ?`,
      values
    );

    await audit(auth.user, editAction(currentDeal, updates, values), 'deal', id, currentDeal.title);
    refreshDeals();
    return NextResponse.json({
      success: true,
      message: 'Deal updated successfully',
    });
  } catch (error) {
    console.error('Error updating deal:', error);
    return NextResponse.json({ error: 'Failed to update deal' }, { status: 500 });
  }
}