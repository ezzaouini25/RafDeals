import { NextRequest, NextResponse } from 'next/server';
import { dbGetUserByIdentifier, dbUpgradePasswordHash } from '@/lib/admin-db';
import { hashPassword, verifyPassword } from '@/lib/password';
import { createSessionToken } from '@/lib/admin-auth';
import { sessionSecret } from '@/lib/session-rules';
import { createLoginLimiter, type LoginAttempt } from '@/lib/login-limit';
import { clientIp } from '@/lib/client-ip';
import { audit } from '@/lib/audit';

const startAttempt = createLoginLimiter();

// Store an old SHA-256 password again with scrypt. A failure must not stop the login.
async function upgradePasswordHash(id: number, password: string, oldHash: string) {
  try {
    if (!(await dbUpgradePasswordHash(id, oldHash, await hashPassword(password)))) {
      console.warn(`Password of user ${id} was not upgraded: the users.password column is too short.`);
    }
  } catch (error) {
    // Only the error code: a database message can quote the value
    console.error(`Password of user ${id} was not upgraded:`, (error as { code?: string }).code ?? 'unknown error');
  }
}

export async function POST(request: NextRequest) {
  let attempt: LoginAttempt | undefined;
  try {
    const { identifier, password } = await request.json();

    if (!identifier || !password) {
      return NextResponse.json(
        { error: 'Username/email and password are required' },
        { status: 400 }
      );
    }

    // Stop before the password check, so a missing secret cannot be used to test passwords
    if (!sessionSecret()) {
      return NextResponse.json({ error: 'Failed to create session' }, { status: 500 });
    }

    attempt = startAttempt(clientIp(request.headers), String(identifier));
    if (!attempt.allowed) {
      return NextResponse.json(
        { error: 'Invalid credentials. Too many attempts, please try again later.' },
        { status: 429, headers: { 'Retry-After': String(attempt.retryAfter) } }
      );
    }

    // Get user from database
    const user = await dbGetUserByIdentifier(identifier);

    // Check the password first: an unknown user and a wrong password must look
    // the same, and only the owner of an account may learn that it is blocked
    const check = await verifyPassword(password, user?.password);

    if (!user || !check.ok) {
      attempt.failed();
      // Only a name that exists is kept: what was typed may be a password in the wrong box
      await audit(user ? { id: user.id, role: user.role, username: user.username } : null, 'sign-in failed');
      return NextResponse.json(
        { error: 'Invalid credentials' },
        { status: 401 }
      );
    }

    // The password was right, so this is not a guess
    attempt.succeeded();

    const who = { id: user.id, role: user.role, username: user.username };
    if (user.is_blocked === 1 || user.is_blocked === true || user.is_active === 0 || user.is_active === false) {
      await audit(who, 'sign-in refused');
    }

    // Check if user is blocked
    if (user.is_blocked === 1 || user.is_blocked === true) {
      return NextResponse.json(
        { 
          error: 'Your account has been suspended. Please contact support.',
          status: 'blocked' 
        },
        { status: 403 }
      );
    }

    // Check if user is inactive
    if (user.is_active === 0 || user.is_active === false) {
      return NextResponse.json(
        { 
          error: 'Your account is inactive. Please contact support.',
          status: 'inactive' 
        },
        { status: 403 }
      );
    }

    if (check.legacy) {
      await upgradePasswordHash(user.id, password, user.password!);
    }

    // Create session user
    const sessionUser = {
      id: user.id,
      name: user.name || user.username,
      username: user.username,
      email: user.email,
      role: user.role,
      picture: user.picture ?? null, 
    };

    // The session version exists only after the roles migration; before it, 0
    const token = createSessionToken({ id: user.id, role: user.role, sv: Number(user.session_version ?? 0) });

    if (!token) {
      return NextResponse.json(
        { error: 'Failed to create session' },
        { status: 500 }
      );
    }

    const response = NextResponse.json({
      success: true,
      user: sessionUser,
    });

    // ✅ Set cookie with proper options
    response.cookies.set('admin_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 24, // 24 hours
      path: '/',
      sameSite: 'lax',
    });

    await audit(who, 'sign-in');
    console.log('✅ Login successful, user id', user.id);
    return response;

  } catch (error: any) {
    // A JSON parse error quotes the request body, which holds the password
    console.error('Login error:', error instanceof SyntaxError ? 'the request body is not valid JSON' : error);
    if (attempt?.allowed) attempt.cancelled();
    return NextResponse.json(
      { error: 'An error occurred during login' },
      { status: 500 }
    );
  }
}