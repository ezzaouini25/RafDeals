import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { clientIp } from '@/lib/client-ip';
import { createRateLimiter, isBotUserAgent } from '@/lib/request-guard';

// Page-view beacon. Offer, deal and article pages are cached, so views are counted by
// this request instead of during rendering.
// Limit: 30 requests per IP per minute, per server instance (see lib/request-guard.ts).
const allow = createRateLimiter(30, 60_000);

const TABLES = { offer: 'offers', deal: 'deals', article: 'articles' } as const;
type ContentType = keyof typeof TABLES;

const empty = (status: number) => new NextResponse(null, { status });

// Accepts exactly {"type": "offer" | "deal" | "article", "id": <positive integer>}.
function parseTarget(body: string): { type: ContentType; id: number } | null {
  if (body.length > 100) return null;
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (Object.keys(data).sort().join() !== 'id,type') return null;

  const { type, id } = data as { type: unknown; id: unknown };
  if (typeof type !== 'string' || !Object.hasOwn(TABLES, type)) return null;
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) return null;
  return { type: type as ContentType, id };
}

export async function POST(request: NextRequest) {
  if (isBotUserAgent(request.headers.get('user-agent'))) return empty(204);
  if (!allow(clientIp(request.headers))) return empty(429);

  const target = parseTarget(await request.text());
  if (!target) return empty(400);
  const { type, id } = target;

  try {
    // Only active items are counted, as when the page getters did the counting.
    const [result] = await pool.execute(
      `UPDATE ${TABLES[type]} SET views = views + 1, updated_at = updated_at WHERE id = ? AND is_active = 1`,
      [id]
    );
    if ((result as { affectedRows: number }).affectedRows > 0) {
      await pool.execute(
        `INSERT INTO analytics (content_id, type, views, clicks, date)
         VALUES (?, ?, 1, 0, CURDATE())
         ON DUPLICATE KEY UPDATE views = views + 1`,
        [id, type]
      );
    }
    return empty(204);
  } catch (error) {
    console.error('Error tracking view:', error);
    return empty(500);
  }
}
