import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { requirePermission, type SignedInAdmin } from '@/lib/admin-guard';
import { hashPassword, passwordColumnFits } from '@/lib/password';
import { audit } from '@/lib/audit';
import { ROLES } from '@/lib/permissions';
import {
  changeError,
  createError,
  deleteError,
  passwordError,
  removesOwner,
  resetPasswordError,
  type AccountChange,
} from '@/lib/user-rules';

// Owners handle every account, admins handle editors (lib/user-rules.ts). A new role, a
// disabled account or a reset password raises the account's session version, so its
// sessions end at their next request.
//
// Before the roles migration this works as it did, for admins, with one difference that
// also applies afterwards: nobody changes their own role, status or password here.

const ROLES_BEFORE = ['admin', 'editor', 'user'];

const rulesFor = (user: SignedInAdmin) => ({
  actor: { id: user.id, role: user.rolesActive ? user.role : 'owner' },
  roles: user.rolesActive ? (ROLES as readonly string[]) : ROLES_BEFORE,
});

const refuse = (error: string, status = 403) => NextResponse.json({ error }, { status });

// The new hash, or null if the column is too short to hold it
async function newPasswordHash(password: string): Promise<string | null> {
  const hash = await hashPassword(password);
  return (await passwordColumnFits(pool, hash)) ? hash : null;
}

const columnTooShort = () => refuse('The database password column is too short. Ask the site owner to update it.', 500);

async function findAccount(id: unknown) {
  if (!Number.isSafeInteger(Number(id)) || Number(id) < 1) return null;
  const [rows] = await pool.execute('SELECT * FROM users WHERE id = ? LIMIT 1', [Number(id)]);
  return (rows as any[])[0] ?? null;
}

const LAST_OWNER = 'The last active owner cannot be demoted, disabled or deleted.';

// Runs a change that takes an owner away only while the person doing it is still an active
// owner. The owner rows are locked, so two owners cannot remove each other at once.
async function asRemainingOwner(actorId: number, sql: string, values: any[]): Promise<boolean> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [owners] = await connection.execute(
      "SELECT id FROM users WHERE role = 'owner' AND is_active = 1 AND is_blocked = 0 FOR UPDATE",
    );
    if (!(owners as any[]).some((owner) => owner.id === actorId)) {
      await connection.rollback();
      return false;
    }
    await connection.execute(sql, values);
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

// ============================================================
// GET - Fetch users with search & pagination
// ============================================================
export async function GET(request: NextRequest) {
  const auth = await requirePermission('editors.manage');
  if (!auth.ok) return auth.response;

  try {
    const searchParams = request.nextUrl.searchParams;
    const search = searchParams.get('search') || '';
    const limit = 20;
    // A whole number from 1 to 100000: it goes into the SQL text as OFFSET
    const requested = Math.floor(Number(searchParams.get('page')));
    const page = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 100_000) : 1;
    const offset = (page - 1) * limit;

    let whereClause = 'WHERE 1=1';
    const params: any[] = [];

    // An admin sees editor accounts only
    if (!auth.user.can('admins.manage')) {
      whereClause += " AND role = 'editor'";
    }

    if (search) {
      whereClause += ' AND (username LIKE ? OR email LIKE ? OR name LIKE ?)';
      const searchTerm = `%${search}%`;
      params.push(searchTerm, searchTerm, searchTerm);
    }

    // Named columns: the password never leaves the database
    const [users] = await pool.execute(
      `SELECT id, username, email, name, role, is_active, is_blocked, created_at${
        auth.user.rolesActive ? ', must_change_password' : ''
      }
       FROM users
       ${whereClause}
       ORDER BY created_at DESC
       LIMIT ${limit} OFFSET ${offset}`,
      params
    );

    const [totalResult] = await pool.execute(
      `SELECT COUNT(*) as total FROM users ${whereClause}`,
      params
    );

    return NextResponse.json({
      users,
      total: (totalResult as any[])[0]?.total || 0,
      totalPages: Math.ceil(((totalResult as any[])[0]?.total || 0) / limit),
      page,
      rolesActive: auth.user.rolesActive,
    });

  } catch (error) {
    console.error('Error fetching users:', error);
    return refuse('Failed to fetch users', 500);
  }
}

// ============================================================
// POST - Create new user
// ============================================================
export async function POST(request: NextRequest) {
  const auth = await requirePermission('editors.manage');
  if (!auth.ok) return auth.response;

  try {
    const { username, email, name, password, role, is_active, is_blocked } = await request.json();
    const { actor, roles } = rulesFor(auth.user);
    const newRole = role || (auth.user.rolesActive ? 'editor' : 'user');

    const refused = createError(actor, newRole, roles);
    if (refused) return refuse(refused);
    if (!username || !email) return refuse('Username and email are required.', 400);
    const weak = passwordError(password);
    if (weak) return refuse(weak, 400);

    // Check if username or email already exists
    const [existing] = await pool.execute(
      'SELECT id FROM users WHERE username = ? OR email = ?',
      [username, email]
    );

    if ((existing as any[]).length > 0) {
      return refuse('Username or email already exists', 400);
    }

    const hashedPassword = await newPasswordHash(password);
    if (!hashedPassword) return columnTooShort();

    // With roles: the new person replaces this password at the first sign-in
    const first = auth.user.rolesActive;
    const [result] = await pool.execute(
      `INSERT INTO users (username, email, name, password, role, is_active, is_blocked${first ? ', must_change_password' : ''})
       VALUES (?, ?, ?, ?, ?, ?, ?${first ? ', 1' : ''})`,
      [username, email, name || null, hashedPassword, newRole, is_active !== false, is_blocked === true]
    );
    await audit(auth.user, 'user created', 'user', (result as any).insertId, `${username} (${newRole})`);

    return NextResponse.json({
      success: true,
      id: (result as any).insertId,
    });

  } catch (error) {
    console.error('Error creating user:', (error as { code?: string }).code ?? error);
    return refuse('Failed to create user', 500);
  }
}

// ============================================================
// PUT - Update user (name, email, username, role, status)
// A field that is left out stays as it is.
// ============================================================
export async function PUT(request: NextRequest) {
  const auth = await requirePermission('editors.manage');
  if (!auth.ok) return auth.response;

  try {
    const { id, username, email, name, password, role, is_active, is_blocked } = await request.json();
    const target = await findAccount(id);
    if (!target) return refuse('User not found', 404);
    const { actor, roles } = rulesFor(auth.user);

    const next = {
      username: username || target.username,
      email: email || target.email,
      name: name === undefined ? target.name : name || null,
      role: role || target.role,
      is_active: is_active === undefined ? Boolean(target.is_active) : is_active !== false && is_active !== 0,
      is_blocked: is_blocked === undefined ? Boolean(target.is_blocked) : Boolean(is_blocked),
    };
    const roleChanged = next.role !== target.role;
    const stopped = (!next.is_active && Boolean(target.is_active)) || (next.is_blocked && !target.is_blocked);
    const change: AccountChange = {
      role: next.role,
      ...(next.is_active !== Boolean(target.is_active) && { is_active: next.is_active }),
      ...(next.is_blocked !== Boolean(target.is_blocked) && { is_blocked: next.is_blocked }),
      details:
        next.username !== target.username || next.email !== target.email || (next.name ?? '') !== (target.name ?? ''),
    };

    const refused = changeError(actor, target, change, roles);
    if (refused) return refuse(refused);

    const updates = ['username = ?', 'email = ?', 'name = ?', 'role = ?', 'is_active = ?', 'is_blocked = ?'];
    const values: any[] = [next.username, next.email, next.name, next.role, next.is_active, next.is_blocked];

    if (password) {
      const notAllowed = resetPasswordError(actor, target);
      if (notAllowed) return refuse(notAllowed);
      const weak = passwordError(password);
      if (weak) return refuse(weak, 400);
      const hashedPassword = await newPasswordHash(password);
      if (!hashedPassword) return columnTooShort();
      updates.push('password = ?');
      values.push(hashedPassword);
      if (auth.user.rolesActive) updates.push('must_change_password = 1');
    }

    if (auth.user.rolesActive && (roleChanged || stopped || password)) {
      updates.push('session_version = session_version + 1');
    }

    const sql = `UPDATE users SET ${updates.join(', ')} WHERE id = ?`;
    values.push(target.id);

    if (removesOwner(target, change)) {
      if (!(await asRemainingOwner(actor.id, sql, values))) return refuse(LAST_OWNER, 400);
    } else {
      await pool.execute(sql, values);
    }

    const did = [
      roleChanged && `role ${target.role} to ${next.role}`,
      stopped && 'disabled',
      !stopped && ((next.is_active && !target.is_active) || (!next.is_blocked && target.is_blocked)) && 'enabled',
      password && 'password reset',
    ].filter(Boolean);
    const action = roleChanged ? 'role changed' : stopped ? 'user disabled' : password ? 'password reset' : did.length ? 'user enabled' : 'user edited';
    await audit(auth.user, action, 'user', target.id, did.length ? `${next.username}: ${did.join(', ')}` : next.username);

    return NextResponse.json({ success: true });

  } catch (error) {
    console.error('Error updating user:', (error as { code?: string }).code ?? error);
    return refuse('Failed to update user', 500);
  }
}

// ============================================================
// DELETE - Delete user
// ============================================================
export async function DELETE(request: NextRequest) {
  const auth = await requirePermission('admins.manage');
  if (!auth.ok) return auth.response;

  try {
    const { id } = await request.json();
    const target = await findAccount(id);
    if (!target) return refuse('User not found', 404);
    const { actor } = rulesFor(auth.user);

    const refused = deleteError(actor, target);
    if (refused) return refuse(refused);

    const sql = 'DELETE FROM users WHERE id = ?';
    if (removesOwner(target, 'delete')) {
      if (!(await asRemainingOwner(actor.id, sql, [target.id]))) return refuse(LAST_OWNER, 400);
    } else {
      await pool.execute(sql, [target.id]);
    }
    await audit(auth.user, 'user deleted', 'user', target.id, `${target.username} (${target.role})`);

    return NextResponse.json({ success: true });

  } catch (error) {
    console.error('Error deleting user:', error);
    return refuse('Failed to delete user', 500);
  }
}

// ============================================================
// PATCH - Reset someone else's password
// ============================================================
export async function PATCH(request: NextRequest) {
  const auth = await requirePermission('editors.manage');
  if (!auth.ok) return auth.response;

  try {
    const { id, password } = await request.json();
    const target = await findAccount(id);
    if (!target) return refuse('User not found', 404);
    const { actor } = rulesFor(auth.user);

    const refused = resetPasswordError(actor, target);
    if (refused) return refuse(refused);
    const weak = passwordError(password);
    if (weak) return refuse(weak, 400);

    const hashedPassword = await newPasswordHash(password);
    if (!hashedPassword) return columnTooShort();

    await pool.execute(
      `UPDATE users SET password = ?${
        auth.user.rolesActive ? ', must_change_password = 1, session_version = session_version + 1' : ''
      } WHERE id = ?`,
      [hashedPassword, target.id]
    );
    await audit(auth.user, 'password reset', 'user', target.id, target.username);

    return NextResponse.json({ success: true });

  } catch (error) {
    console.error('Error changing password:', (error as { code?: string }).code ?? error);
    return refuse('Failed to change password', 500);
  }
}
