import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/lib/admin-guard';
import { storeImage, type UploadFolder } from '@/lib/image-upload';
import { createRateLimiter } from '@/lib/request-guard';

// The folders the admin screens use. Any other "type" is refused.
const ADMIN_FOLDERS: UploadFolder[] = ['articles', 'deals', 'legal-pages', 'offers'];

// For accounts that cannot publish (editors): 30 uploads in 10 minutes, per server instance
const allowEditor = createRateLimiter(30, 10 * 60_000);

export async function POST(request: NextRequest) {
  const auth = await requirePermission('media.upload');
  if (!auth.ok) return auth.response;
  if (!auth.user.can('content.publish') && !allowEditor(String(auth.user.id))) {
    return NextResponse.json({ error: 'Too many uploads. Please wait a few minutes.' }, { status: 429 });
  }

  try {
    console.log('📸 Upload API called');

    const formData = await request.formData();
    const file = formData.get('file') as File;
    const type = formData.get('type') || 'legal-pages';

    if (!file) {
      console.error('❌ No file uploaded');
      return NextResponse.json(
        { error: 'No file uploaded' },
        { status: 400 }
      );
    }

    console.log('📁 File received: Size:', file.size, 'Type:', file.type);

    const folder = ADMIN_FOLDERS.find((name) => name === type);
    if (!folder) {
      console.error('❌ Unknown upload folder');
      return NextResponse.json(
        { error: 'Unknown upload folder.' },
        { status: 400 }
      );
    }

    // Type, size and content checks, WebP re-encoding and the file name: see lib/image-upload.ts
    const image = await storeImage(file, folder, folder);
    if (!image.ok) {
      console.error('❌ Upload refused:', image.error);
      return NextResponse.json(
        { error: image.error },
        { status: 400 }
      );
    }

    console.log('✅ File uploaded to Blob:', image.url);

    // ✅ Return a local-looking path so existing DB rows and components stay unchanged.
    // The rewrite in next.config.js maps /uploads/... to the Blob host.
    return NextResponse.json({
      url: image.path,
    });

  } catch (error) {
    console.error('❌ Upload error:', error);
    return NextResponse.json(
      { error: 'Failed to upload file' },
      { status: 500 }
    );
  }
}