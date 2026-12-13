import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { audit } from '@/lib/audit';
import { requirePermission } from '@/lib/admin-guard';
import { del } from '@vercel/blob';
import { storeImage } from '@/lib/image-upload';
import { refreshAuthors } from '@/lib/revalidate';
import { pageWindow } from '@/lib/paging';
import { formText, idFromQuery, readFormData } from '@/lib/request-input';

// ============================================================
// GET - Fetch all authors with article, offer, and deal counts
// ============================================================
export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission('content.read');
    if (!auth.ok) return auth.response;

    const searchParams = request.nextUrl.searchParams;
    const search = searchParams.get('search') || '';
    const { page, limit, offset } = pageWindow(searchParams, 20);

    let whereClause = 'WHERE 1=1';
    const params: any[] = [];

    if (search) {
      whereClause += ' AND (a.name LIKE ?)';
      const searchTerm = `%${search}%`;
      params.push(searchTerm);
    }

    const [authors] = await pool.execute(
      `SELECT 
        a.id, 
        a.name, 
        a.picture, 
        a.bio,
        a.is_active, 
        a.created_at, 
        a.updated_at,
        (SELECT COUNT(*) FROM articles WHERE author_id = a.id AND is_active = 1) as article_count,
        (SELECT COUNT(*) FROM offers WHERE author_id = a.id AND is_active = 1) as offer_count,
        (SELECT COUNT(*) FROM deals WHERE author_id = a.id AND is_active = 1) as deal_count
       FROM authors a
       ${whereClause}
       ORDER BY a.created_at DESC
       LIMIT ${limit} OFFSET ${offset}`,
      params
    );

    let totalWhereClause = 'WHERE 1=1';
    const totalParams: any[] = [];

    if (search) {
      totalWhereClause += ' AND (name LIKE ?)';
      totalParams.push(`%${search}%`);
    }

    const [totalResult] = await pool.execute(
      `SELECT COUNT(*) as total FROM authors ${totalWhereClause}`,
      totalParams
    );

    return NextResponse.json({
      authors,
      total: (totalResult as any[])[0]?.total || 0,
      totalPages: Math.ceil(((totalResult as any[])[0]?.total || 0) / limit),
      page,
    });

  } catch (error) {
    console.error('Error fetching authors:', error);
    return NextResponse.json({ error: 'Failed to fetch authors' }, { status: 500 });
  }
}

// ============================================================
// POST - Create new author
// ============================================================
export async function POST(request: NextRequest) {
  try {
    const auth = await requirePermission('categories.manage');
    if (!auth.ok) return auth.response;

    const formData = await readFormData(request);
    if (!formData) return NextResponse.json({ error: 'The form could not be read' }, { status: 400 });
    const name = formText(formData, 'name');
    const bio = formText(formData, 'bio') || null;
    const isActive = formData.get('is_active') === 'true' || formData.get('is_active') === '1';
    const picture = formData.get('picture') as File | null;

    if (!name || name.trim() === '') {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    }

    let picturePath: string | null = null;

    if (picture && picture.size > 0) {
      const image = await storeImage(picture, 'authors', 'author');
      if (!image.ok) {
        return NextResponse.json({ error: image.error }, { status: 400 });
      }

      picturePath = image.path;
    }

    const [result] = await pool.execute(
      'INSERT INTO authors (name, picture, bio, is_active) VALUES (?, ?, ?, ?)',
      [name.trim(), picturePath, bio, isActive ? 1 : 0]
    );

    await audit(auth.user, 'created', 'author', (result as any).insertId);
    refreshAuthors();
    return NextResponse.json({
      success: true,
      id: (result as any).insertId,
      message: 'Author created successfully'
    });

  } catch (error) {
    console.error('Error creating author:', error);
    return NextResponse.json({ error: 'Failed to create author' }, { status: 500 });
  }
}

// ============================================================
// PUT - Update author
// ============================================================
export async function PUT(request: NextRequest) {
  try {
    const auth = await requirePermission('categories.manage');
    if (!auth.ok) return auth.response;

    const searchParams = request.nextUrl.searchParams;
    const id = idFromQuery(searchParams);

    if (id === null) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    const formData = await readFormData(request);
    if (!formData) return NextResponse.json({ error: 'The form could not be read' }, { status: 400 });
    const name = formText(formData, 'name');
    const bio = formText(formData, 'bio') || null;
    const isActive = formData.get('is_active') === 'true' || formData.get('is_active') === '1';
    const picture = formData.get('picture') as File | null;
    const removePicture = formData.get('remove_picture') === 'true';

    if (!name || name.trim() === '') {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    }

    const [currentRows] = await pool.execute(
      'SELECT picture, bio FROM authors WHERE id = ?',
      [id]
    );
    const currentAuthor = (currentRows as any[])[0];
    if (!currentAuthor) {
      return NextResponse.json({ error: 'Author not found' }, { status: 404 });
    }

    let picturePath = currentAuthor.picture;

    // Check and store the new picture first, so a refused file never costs the old one
    let newPicturePath: string | null = null;
    if (picture && picture.size > 0) {
      const image = await storeImage(picture, 'authors', 'author');
      if (!image.ok) {
        return NextResponse.json({ error: image.error }, { status: 400 });
      }
      newPicturePath = image.path;
    }

    // Remove the old picture from Blob
    if (removePicture && picturePath) {
      await deleteBlobFromPath(picturePath);
      picturePath = null;
    }

    if (newPicturePath) {
      // Delete the existing picture from Blob, now that the new one is stored
      if (currentAuthor.picture) {
        await deleteBlobFromPath(currentAuthor.picture);
      }

      picturePath = newPicturePath;
    }

    await pool.execute(
      'UPDATE authors SET name = ?, picture = ?, bio = ?, is_active = ? WHERE id = ?',
      [name.trim(), picturePath, bio, isActive ? 1 : 0, id]
    );

    await audit(auth.user, 'edited', 'author', id);
    refreshAuthors();
    return NextResponse.json({
      success: true,
      message: 'Author updated successfully'
    });

  } catch (error) {
    console.error('Error updating author:', error);
    return NextResponse.json({ error: 'Failed to update author' }, { status: 500 });
  }
}

// ============================================================
// DELETE - Delete author
// ============================================================
export async function DELETE(request: NextRequest) {
  try {
    const auth = await requirePermission('categories.manage');
    if (!auth.ok) return auth.response;

    const searchParams = request.nextUrl.searchParams;
    const id = idFromQuery(searchParams);

    if (id === null) {
      return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
    }

    const [rows] = await pool.execute(
      'SELECT picture FROM authors WHERE id = ?',
      [id]
    );
    const author = (rows as any[])[0];
    if (!author) {
      return NextResponse.json({ error: 'Author not found' }, { status: 404 });
    }

    // Delete the picture from Blob
    if (author.picture) {
      await deleteBlobFromPath(author.picture);
    }

    await pool.execute('DELETE FROM authors WHERE id = ?', [id]);

    await audit(auth.user, 'deleted', 'author', id);
    refreshAuthors();
    return NextResponse.json({
      success: true,
      message: 'Author deleted successfully'
    });

  } catch (error) {
    console.error('Error deleting author:', error);
    return NextResponse.json({ error: 'Failed to delete author' }, { status: 500 });
  }
}

// ============================================================
// Helper — delete a Blob from a local-looking DB path
// ============================================================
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