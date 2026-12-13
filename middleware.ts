import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { readAdminSession } from '@/lib/admin-session-edge';
import { allows, pathPermission } from '@/lib/admin-access';

// Admin API paths that must work without a valid session:
// login creates the session, and /me answers 401 by itself.
const OPEN_ADMIN_API = new Set(['/api/admin/auth/login', '/api/admin/auth/me']);

// Hosts that Google Analytics and Google AdSense load from
const GOOGLE_HOSTS = [
  'https://www.googletagmanager.com',
  'https://www.google-analytics.com',
  'https://*.google-analytics.com',
  'https://*.analytics.google.com',
  'https://pagead2.googlesyndication.com',
  'https://*.googlesyndication.com',
  'https://tpc.googlesyndication.com',
  'https://*.doubleclick.net',
  'https://googleads.g.doubleclick.net',
  'https://www.googleadservices.com',
  'https://fundingchoicesmessages.google.com',
  'https://*.adtrafficquality.google',
  'https://www.google.com',
].join(' ');

// No per-request nonce: it would make every page dynamic. So inline scripts stay allowed.
function contentSecurityPolicy(isPreview: boolean): string {
  // Only the development server needs eval
  const evalSource = process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'";

  return [
    "default-src 'self'",
    `script-src 'self'${evalSource} 'unsafe-inline' ${GOOGLE_HOSTS}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: https: ${GOOGLE_HOSTS}`,
    isPreview ? "font-src 'self' data: https:" : "font-src 'self'",
    `connect-src 'self'${isPreview ? ' https:' : ''} ${GOOGLE_HOSTS}`,
    `frame-src 'self' ${GOOGLE_HOSTS}`,
    // A preview is shown in a frame of the same site; the live site is never framed
    `frame-ancestors ${isPreview ? "'self'" : "'none'"}`,
    ...(isPreview ? [] : ["base-uri 'self'", "form-action 'self'"]),
  ].join('; ');
}

// The path without percent-encoding and in lower case, for safe comparing
function plainPath(pathname: string): string {
  try {
    return decodeURIComponent(pathname).toLowerCase();
  } catch {
    // Not valid percent-encoding: check the path as it was sent
    return pathname.toLowerCase();
  }
}

function isUploadPath(pathname: string): boolean {
  return plainPath(pathname).startsWith('/uploads/');
}

function isProtectedAdminPage(pathname: string): boolean {
  const path = plainPath(pathname).replace(/\/+$/, '');
  if (path === '/admin/login') return false;
  return path === '/admin' || path.startsWith('/admin/');
}

// The coarse check: may this role enter this address at all? It trusts only the signed
// cookie. Whether the account may still act is checked by the handlers (lib/admin-guard.ts).
// Before the roles migration (sv 0) it lets every signed-in account through, as before.
function roleMayEnter(session: { role: string; sv: number }, pathname: string): boolean {
  return session.sv === 0 || allows(session.role, true, pathPermission(plainPath(pathname)));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Layer 1 for the admin API. Each route handler checks the account and permission again.
  if (pathname === '/api/admin' || pathname.startsWith('/api/admin/')) {
    if (!OPEN_ADMIN_API.has(pathname)) {
      const session = await readAdminSession(request.cookies.get('admin_session')?.value);
      if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      if (!roleMayEnter(session, pathname)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    return NextResponse.next();
  }

  // Do not send an admin screen to someone who is not signed in, or whose role may not open it
  if (isProtectedAdminPage(pathname)) {
    const session = await readAdminSession(request.cookies.get('admin_session')?.value);
    if (!session) return NextResponse.redirect(new URL('/admin/login', request.url));
    if (!roleMayEnter(session, pathname)) return NextResponse.redirect(new URL('/admin', request.url));
  }

  const response = NextResponse.next();

  const host = request.headers.get('host') || '';
  const isPreview = host.includes('run.app') || host.includes('localhost') || host.includes('127.0.0.1');

  // Security headers
  if (!isPreview) {
    response.headers.set('X-Frame-Options', 'DENY');
  } else {
    // Allow framing inside AI Studio visual preview
    response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  }
  
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('X-DNS-Prefetch-Control', 'on');
  response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');

  // Uploaded files are data, never pages: no script in them may run. This also covers
  // files stored before the upload checks existed. The /uploads rewrite ignores letter
  // case, so compare the same way.
  if (isUploadPath(pathname)) {
    response.headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
    return response;
  }

  response.headers.set('Content-Security-Policy', contentSecurityPolicy(isPreview));

  return response;
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)', '/api/admin/:path*'],
};
