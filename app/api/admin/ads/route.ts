import { NextRequest, NextResponse } from 'next/server';
import { audit } from '@/lib/audit';
import { errorKind } from '@/lib/safe-error';
import { requirePermission } from '@/lib/admin-guard';
import { dbGetAds, dbCreateAd, dbUpdateAd, dbDeleteAd } from '@/lib/admin-db';
import { refreshAds } from '@/lib/revalidate';

export async function GET() {
  try {
    const auth = await requirePermission('site.manage');
    if (!auth.ok) return auth.response;
    const ads = await dbGetAds();
    return NextResponse.json({ ads });
  } catch (err: any) {
    if (err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Access denied: Admin role required' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requirePermission('site.manage');
    if (!auth.ok) return auth.response;
    const body = await req.json();
    const newAd = await dbCreateAd(body);
    await audit(auth.user, 'created', 'advertisement', null);
    refreshAds();
    return NextResponse.json({ success: true, ad: newAd }, { status: 201 });
  } catch (err: any) {
    if (err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Access denied: Admin role required' }, { status: 403 });
    }
    console.error('Error trying to create an advertisement:', errorKind(err));
    return NextResponse.json({ error: 'Failed to create ad' }, { status: 400 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await requirePermission('site.manage');
    if (!auth.ok) return auth.response;
    const { id, ...data } = await req.json();
    if (!id) return NextResponse.json({ error: 'Ad ID is required' }, { status: 400 });
    const updated = await dbUpdateAd(Number(id), data);
    await audit(auth.user, 'edited', 'advertisement', id);
    refreshAds();
    return NextResponse.json({ success: true, ad: updated });
  } catch (err: any) {
    if (err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Access denied: Admin role required' }, { status: 403 });
    }
    console.error('Error trying to update an advertisement:', errorKind(err));
    return NextResponse.json({ error: 'Failed to update ad' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requirePermission('site.manage');
    if (!auth.ok) return auth.response;
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'ID is required' }, { status: 400 });
    await dbDeleteAd(Number(id));
    await audit(auth.user, 'deleted', 'advertisement', id);
    refreshAds();
    return NextResponse.json({ success: true });
  } catch (err: any) {
    if (err.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Access denied: Admin role required' }, { status: 403 });
    }
    console.error('Error trying to delete an advertisement:', errorKind(err));
    return NextResponse.json({ error: 'Failed to delete ad' }, { status: 400 });
  }
}
