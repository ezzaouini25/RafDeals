import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { audit } from '@/lib/audit';
import { requirePermission } from '@/lib/admin-guard';
import { createSessionToken } from '@/lib/admin-auth';
import { passwordError } from '@/lib/user-rules';
import { hashPassword, passwordColumnFits, verifyPassword } from '@/lib/password';
import { del } from '@vercel/blob';
import { storeImage } from '@/lib/image-upload';
import { refreshHomepage } from '@/lib/revalidate';

// This route is each person's own profile, for every role.
// - The user id comes from the session only, never from the request.
// - role, is_active and is_blocked are never read from the request, so nobody can
//   change them here (admins manage them in /api/admin/users).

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

// ============================================================
// GET - Fetch current user profile
// ============================================================
export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission('account.own');
    if (!auth.ok) return auth.response;
    const sessionUser = auth.user;

    const [rows] = await pool.execute(
      `SELECT id, name, username, email, role, is_active, is_blocked, created_at, picture
       FROM users 
       WHERE id = ? AND is_active = 1 AND is_blocked = 0`,
      [sessionUser.id]
    );

    const user = (rows as any[])[0];
    if (!user) {
      return NextResponse.json({ error: 'User not found or inactive' }, { status: 404 });
    }

    return NextResponse.json({ success: true, user });
  } catch (error) {
    console.error('Error fetching user settings:', error);
    return NextResponse.json({ error: 'Failed to fetch settings' }, { status: 500 });
  }
}

// ============================================================
// PUT - Update current user profile
// ============================================================
export async function PUT(request: NextRequest) {
  try {
    const auth = await requirePermission('account.own');
    if (!auth.ok) return auth.response;
    const sessionUser = auth.user;

    const formData = await request.formData();

    const name = formData.get('name') as string;
    const username = formData.get('username') as string;
    const email = formData.get('email') as string;
    const currentPassword = formData.get('currentPassword') as string;
    const newPassword = formData.get('newPassword') as string;
    const pictureFile = formData.get('picture') as File | null;
    const removePicture = formData.get('remove_picture') === 'true';

    const [rows] = await pool.execute(
      'SELECT * FROM users WHERE id = ?',
      [sessionUser.id]
    );
    const currentUser = (rows as any[])[0];

    if (!currentUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const updates: string[] = [];
    const values: any[] = [];
    const rolesActive = currentUser.session_version !== undefined;
    let newVersion: number | null = null;

    // A first password set by someone else must be replaced before anything else changes
    if (sessionUser.mustChangePassword && !newPassword) {
      return NextResponse.json({ error: 'Choose a new password first.' }, { status: 400 });
    }

    // A field that is missing or empty keeps its stored value.
    // (formData.get gives null for a missing field, not undefined.)

    // Update name
    if (name) {
      updates.push('name = ?');
      values.push(name);
    }

    // Update username
    if (username) {
      const [existingUsername] = await pool.execute(
        'SELECT id FROM users WHERE username = ? AND id != ?',
        [username, sessionUser.id]
      );
      if ((existingUsername as any[]).length > 0) {
        return NextResponse.json({ error: 'Username already exists' }, { status: 400 });
      }
      updates.push('username = ?');
      values.push(username);
    }

    // Update email
    if (email) {
      const [existingEmail] = await pool.execute(
        'SELECT id FROM users WHERE email = ? AND id != ?',
        [email, sessionUser.id]
      );
      if ((existingEmail as any[]).length > 0) {
        return NextResponse.json({ error: 'Email already exists' }, { status: 400 });
      }
      updates.push('email = ?');
      values.push(email);
    }

    // Update password
    if (newPassword && newPassword !== '') {
      if (!(await verifyPassword(currentPassword || '', currentUser.password)).ok) {
        return NextResponse.json({ error: 'Current password is incorrect' }, { status: 400 });
      }
      const weak = passwordError(newPassword) ?? (newPassword === currentPassword ? 'Choose a different password.' : null);
      if (weak) {
        return NextResponse.json({ error: weak }, { status: 400 });
      }
      const hashedNew = await hashPassword(newPassword);
      if (!(await passwordColumnFits(pool, hashedNew))) {
        return NextResponse.json({ error: 'The database password column is too short. Ask the site owner to update it.' }, { status: 500 });
      }
      updates.push('password = ?');
      values.push(hashedNew);
      if (rolesActive) {
        // Other sessions of this account end here; this one gets a new cookie below
        newVersion = Number(currentUser.session_version) + 1;
        updates.push('session_version = ?', 'must_change_password = ?');
        values.push(newVersion, 0);
      }
    }

    // Check and store the new picture first, so a refused file never costs the old one
    let newPicturePath: string | null = null;
    if (pictureFile && pictureFile.size > 0) {
      const image = await storeImage(pictureFile, 'users', `user_${sessionUser.id}`);
      if (!image.ok) {
        return NextResponse.json({ error: image.error }, { status: 400 });
      }
      newPicturePath = image.path;
    }

    // Handle image removal
    if (removePicture && currentUser.picture) {
      await deleteBlobFromPath(currentUser.picture);
      updates.push('picture = ?');
      values.push(null);
    }

    // Handle new image upload
    if (newPicturePath) {
      // Delete old picture from Blob if exists
      if (currentUser.picture) {
        await deleteBlobFromPath(currentUser.picture);
      }

      updates.push('picture = ?');
      values.push(newPicturePath);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
    }

    values.push(sessionUser.id);

    await pool.execute(
      `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
      values
    );

    const [updatedRows] = await pool.execute(
      `SELECT id, name, username, email, role, is_active, is_blocked, created_at, picture
       FROM users WHERE id = ?`,
      [sessionUser.id]
    );
    const updated = (updatedRows as any[])[0];

    await audit(sessionUser, newPassword ? 'password changed' : 'edited', 'own account', sessionUser.id);
    refreshHomepage();
    const response = NextResponse.json({
      success: true,
      message: 'Settings updated successfully',
      user: updated,
    });
    if (newVersion !== null) {
      response.cookies.set('admin_session', createSessionToken({ id: sessionUser.id, role: sessionUser.role, sv: newVersion }), {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        maxAge: 60 * 60 * 24,
        path: '/',
        sameSite: 'lax',
      });
    }
    return response;
  } catch (error) {
    console.error('Error updating settings:', error);
    return NextResponse.json({ error: 'Failed to update settings' }, { status: 500 });
  }
}