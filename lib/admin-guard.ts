// The full check of an admin request, in the Node runtime. The cookie only says who signed
// in; whether that account may still act is read from the database on every request, so a
// disabled account or a changed role or password takes effect at the next request.
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import pool from '@/lib/db';
import { verifySessionToken } from '@/lib/admin-auth';
import { allows } from '@/lib/admin-access';
import type { Permission } from '@/lib/permissions';

export interface SignedInAdmin {
  id: number;
  role: string;
  name: string;
  username: string;
  email: string;
  picture: string | null;
  // false until docs/migrations/2026-12-roles-audit-stats.sql has been run
  rolesActive: boolean;
  mustChangePassword: boolean;
  can(permission: Permission): boolean;
}

export type Guard = { ok: true; user: SignedInAdmin } | { ok: false; response: NextResponse };

const refuse = (status: number, error: string): Guard => ({ ok: false, response: NextResponse.json({ error }, { status }) });

// Signed in, with an account that is still allowed in
export async function currentAdmin(): Promise<Guard> {
  const token = (await cookies()).get('admin_session')?.value;
  const session = token ? verifySessionToken(token) : null;
  if (!session) return refuse(401, 'Unauthorized');

  let row: any;
  try {
    const [rows] = await pool.execute('SELECT * FROM users WHERE id = ? LIMIT 1', [session.id]);
    row = (rows as any[])[0];
  } catch (error) {
    console.error('Could not check the admin account:', (error as { code?: string }).code ?? 'query failed');
    return refuse(503, 'The account could not be checked. Please try again.');
  }
  if (!row) return refuse(401, 'Unauthorized');

  // The row itself shows whether the migration has been run
  const rolesActive = row.session_version !== undefined;
  const stopped = row.is_active === 0 || row.is_active === false || row.is_blocked === 1 || row.is_blocked === true;
  const version = rolesActive ? Number(row.session_version) : 0;
  if (stopped || row.role !== session.role || session.sv !== version) return refuse(401, 'Unauthorized');

  return {
    ok: true,
    user: {
      id: session.id,
      role: row.role,
      name: row.name || row.username,
      username: row.username,
      email: row.email,
      picture: row.picture ?? null,
      rolesActive,
      mustChangePassword: rolesActive && Boolean(row.must_change_password),
      can: (permission) => allows(row.role, rolesActive, permission),
    },
  };
}

// The first two lines of every admin handler:
//   const auth = await requirePermission('content.publish');
//   if (!auth.ok) return auth.response;
// A refusal never says which permission was missing.
export async function requirePermission(permission: Permission): Promise<Guard> {
  const auth = await currentAdmin();
  if (!auth.ok) return auth;
  const { user } = auth;
  // A first password set by someone else opens only the page where it is replaced
  if (!user.can(permission) || (user.mustChangePassword && permission !== 'account.own')) return refuse(403, 'Forbidden');
  return auth;
}
