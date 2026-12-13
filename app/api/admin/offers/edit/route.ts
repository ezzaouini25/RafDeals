import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { errorKind } from '@/lib/safe-error';
import { del } from '@vercel/blob';
import { audit, editAction } from '@/lib/audit';
import { requirePermission } from '@/lib/admin-guard';
import { applyReviewRules, mayEdit } from '@/lib/content-review';
import { refreshOffers } from '@/lib/revalidate';
import { hasItemFields } from '@/lib/item-fields';
import { readItemFields, type ItemField } from '@/lib/item-terms';
import { hasGuideFields, hasRewardFields, readRewardFields, type RewardField } from '@/lib/reward-fields';
import { readGuideFields } from '@/lib/item-guide';

// Helper — delete a Blob from a local-looking DB path
async function deleteBlobFromPath(localPath: string) {
  if (!localPath) return;
  const storeHost = process.env.BLOB_STORE_HOST;
  if (!storeHost) {
    console.warn('⚠️ BLOB_STORE_HOST not set, skipping delete');
    return;
  }
  try {
    const cleanPath = localPath.startsWith('/') ? localPath : `/${localPath}`;
    const blobUrl = `https://${storeHost}${cleanPath}`;
    await del(blobUrl);
    console.log(`✅ Deleted blob: ${blobUrl}`);
  } catch (e) {
    console.warn(`⚠️ Could not delete blob: ${localPath}`, e);
  }
}

// ✅ GET - Fetch single offer by ID (for edit page)
export async function GET(request: NextRequest) {
  const auth = await requirePermission('content.read');
  if (!auth.ok) return auth.response;

  try {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Offer ID is required' }, { status: 400 });
    }

    const [rows] = await pool.execute('SELECT * FROM offers WHERE id = ?', [id]);

    const offer = (rows as any[])[0];

    if (!offer) {
      return NextResponse.json({ error: 'Offer not found' }, { status: 404 });
    }

    return NextResponse.json({ offer });
  } catch (error) {
    console.error('Error fetching offer:', error);
    return NextResponse.json({ error: 'Failed to fetch offer' }, { status: 500 });
  }
}

// ✅ PUT - Update offer
export async function PUT(request: NextRequest) {
  const auth = await requirePermission('content.edit_own_draft');
  if (!auth.ok) return auth.response;

  try {
    const formData = await request.formData();

    const id = parseInt(formData.get('id') as string);

    if (isNaN(id)) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    const [rows] = await pool.execute('SELECT * FROM offers WHERE id = ?', [id]);
    const currentOffer = (rows as any[])[0];

    if (!currentOffer) {
      return NextResponse.json({ error: 'Offer not found' }, { status: 404 });
    }
    if (!mayEdit(auth.user, currentOffer)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const updates: string[] = [];
    const values: any[] = [];

    const title = formData.get('title');
    const slug = formData.get('slug');
    const content = formData.get('content');
    const offer_link = formData.get('offer_link');
    const payout_amount = formData.get('payout_amount');
    const pay_name = formData.get('pay_name');
    const brand_name = formData.get('brand_name');
    const category_id = formData.get('category_id');
    const author_id = formData.get('author_id');
    const rating = formData.get('rating');
    const withdraw_method = formData.get('withdraw_method');
    const country = formData.get('country') as string || '';
    const verified_date = formData.get('verified_date');
    const meta_title = formData.get('meta_title');
    const meta_description = formData.get('meta_description');
    const meta_keywords = formData.get('meta_keywords');
    const is_active = formData.get('is_active');
    const is_boosted = formData.get('is_boosted');
    const cover_image = formData.get('cover_image') as string || null;
    const remove_image = formData.get('remove_image') === 'true';

    // ✅ Safely handle text fields
    if (title !== null && title !== '') { updates.push('title = ?'); values.push(title); }
    if (slug !== null && slug !== '') { updates.push('slug = ?'); values.push(slug); }
    if (content !== null && content !== '') { updates.push('content = ?'); values.push(content); }
    if (offer_link !== null && offer_link !== '') { updates.push('offer_link = ?'); values.push(offer_link); }
    if (payout_amount !== null) { updates.push('payout_amount = ?'); values.push(payout_amount === '' ? null : payout_amount); }
    if (pay_name !== null) { updates.push('pay_name = ?'); values.push(pay_name === '' ? null : pay_name); }
    if (brand_name !== null) { updates.push('brand_name = ?'); values.push(brand_name === '' ? null : brand_name); }

    // ✅ Safely handle numbers (convert empty strings to null)
    if (category_id !== null) {
      const cid = parseInt(category_id as string);
      updates.push('category_id = ?');
      values.push(isNaN(cid) ? null : cid);
    }
    if (author_id !== null) {
      const aid = parseInt(author_id as string);
      updates.push('author_id = ?');
      values.push(isNaN(aid) ? null : aid);
    }
    if (rating !== null) {
      const r = parseFloat(rating as string);
      updates.push('rating = ?');
      values.push(isNaN(r) ? null : r);
    }

    if (withdraw_method !== null) { updates.push('withdraw_method = ?'); values.push(withdraw_method === '' ? null : withdraw_method); }
    if (country !== null) { updates.push('country = ?'); values.push(country); }

    if (verified_date !== null) {
      updates.push('verified_date = ?');
      values.push(verified_date === '' ? null : verified_date);
    }

    if (meta_title !== null) { updates.push('meta_title = ?'); values.push(meta_title === '' ? null : meta_title); }
    if (meta_description !== null) { updates.push('meta_description = ?'); values.push(meta_description === '' ? null : meta_description); }
    if (meta_keywords !== null) { updates.push('meta_keywords = ?'); values.push(meta_keywords === '' ? null : meta_keywords); }

    if (is_active !== null) { updates.push('is_active = ?'); values.push(is_active === 'true' || is_active === '1' ? 1 : 0); }
    if (is_boosted !== null) { updates.push('is_boosted = ?'); values.push(is_boosted === 'true' || is_boosted === '1' ? 1 : 0); }

    if (await hasItemFields(pool, 'offers')) {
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

    if (await hasRewardFields(pool, 'offers')) {
      const read = readRewardFields(formData, 'offers');
      if (read.error !== undefined) {
        return NextResponse.json({ error: read.error }, { status: 400 });
      }
      // names come from the fixed list in lib/reward-fields.ts
      for (const [name, value] of read.values) {
        updates.push(`${name} = ?`);
        values.push(value);
      }
    }

    if (await hasGuideFields(pool, 'offers')) {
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

    let finalCoverImage = currentOffer.cover_image;

    // ✅ Handle Image Removal — delete old blob from Vercel Blob
    if (remove_image && finalCoverImage) {
      await deleteBlobFromPath(finalCoverImage);
      finalCoverImage = null;
      updates.push('cover_image = ?');
      values.push(null);
    }

    // ✅ Handle New Image — delete old blob if replacing
    if (cover_image && !remove_image) {
      if (finalCoverImage && finalCoverImage !== cover_image) {
        await deleteBlobFromPath(finalCoverImage);
      }
      finalCoverImage = cover_image;
      updates.push('cover_image = ?');
      values.push(cover_image);
    }

    await applyReviewRules(pool, auth.user, 'offers', updates, values);

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
    }

    values.push(id);

    await pool.execute(
      `UPDATE offers SET ${updates.join(', ')} WHERE id = ?`,
      values
    );

    await audit(auth.user, editAction(currentOffer, updates, values), 'offer', id, currentOffer.title);
    refreshOffers();
    return NextResponse.json({
      success: true,
      message: 'Offer updated successfully',
    });
  } catch (error: any) {
    console.error('Error updating offer:', errorKind(error));
    return NextResponse.json({ error: 'Failed to update offer' }, { status: 500 });
  }
}