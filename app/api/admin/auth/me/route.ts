import { NextResponse } from 'next/server';
import { currentAdmin } from '@/lib/admin-guard';
import { PERMISSIONS } from '@/lib/permissions';

const signedOut = (status: number) => NextResponse.json({ user: null, authenticated: false }, { status });

export async function GET() {
  try {
    // Current values from the database, not from the cookie
    const auth = await currentAdmin();
    if (!auth.ok) return signedOut(auth.response.status);
    const { id, name, username, email, role, picture, rolesActive, mustChangePassword, can } = auth.user;

    // The screens show what these allow; every request is checked again on the server
    const permissions = PERMISSIONS.filter(can);
    const user = { id, name, username, email, role, picture, rolesActive, mustChangePassword, permissions };

    return NextResponse.json({ user, authenticated: true });
  } catch (error) {
    console.error('Auth check error:', error);
    return signedOut(401);
  }
}
