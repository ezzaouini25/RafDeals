'use server';

import { headers } from 'next/headers';
import { clientIp } from '@/lib/client-ip';
import pool from '@/lib/db';
import { errorKind } from '@/lib/safe-error';
import { checkBlockStatus } from '@/lib/queries';
import { createRateLimiter } from '@/lib/request-guard';

// Per visitor and server instance (see lib/request-guard.ts): 3 comments in 10 minutes
const allowComment = createRateLimiter(3, 10 * 60_000);

// ============================================================
// FUNCTION: Check if user is blocked (called from client)
// ============================================================
export async function checkUserBlocked(device_fingerprint: string) {
  try {
    const headersList = await headers();
    const ip = clientIp(headersList);
    return await checkBlockStatus(ip, device_fingerprint);
  } catch (error) {
    console.error('Error checking block status:', errorKind(error));
    return { blocked: false };
  }
}

// ============================================================
// FUNCTION: Submit Comment
// ============================================================
export async function submitComment(
  articleSlug: string,
  author_name: string,
  content: string,
  author_email: string,
  device_fingerprint: string
) {
  try {
    const headersList = await headers();
    const ip = clientIp(headersList);

    // Check if blocked
    const blockStatus = await checkBlockStatus(ip, device_fingerprint);
    if (blockStatus.blocked) {
      return {
        success: false,
        blocked: true,
        error: 'You are blocked. Please wait.',
        remaining_seconds: blockStatus.remaining_seconds
      };
    }

    // Validation
    if (!author_name || !author_email || !content) {
      return { success: false, error: 'All fields are required' };
    }

    if (author_name.length < 2) {
      return { success: false, error: 'Name must be at least 2 characters' };
    }

    if (!author_email.includes('@')) {
      return { success: false, error: 'Please enter a valid email address' };
    }

    if (content.length < 10) {
      return { success: false, error: 'Comment must be at least 10 characters' };
    }

    if (!allowComment(ip === 'unknown' ? `device:${device_fingerprint}` : ip)) {
      return { success: false, error: 'Please wait a few minutes before posting another comment.' };
    }

    // Get article ID from slug
    const [articleRows] = await pool.execute(
      'SELECT id FROM articles WHERE slug = ?',
      [articleSlug]
    );
    const articles = articleRows as any[];
    if (articles.length === 0) {
      return { success: false, error: 'Article not found' };
    }
    const articleId = articles[0].id;

    // Saved as not approved: it shows after an owner or admin approves it (Members Area)
    await pool.execute(
      `INSERT INTO comments_testimonials 
       (article_id, type, author_name, author_email, content, ip_address, device_fingerprint, is_approved) 
       VALUES (?, 'comment', ?, ?, ?, ?, ?, 0)`,
      [articleId, author_name.trim(), author_email.trim(), content.trim(), ip, device_fingerprint]
    );

    return { success: true };

  } catch (error: any) {
    console.error('Error submitting comment:', errorKind(error));

    if (error.message && error.message.includes('SPAM_BLOCKED')) {
      return {
        success: false,
        blocked: true,
        error: 'You have been blocked for 24 hours due to excessive submissions.',
        remaining_seconds: 86400
      };
    }

    return { success: false, error: 'Failed to submit comment. Please try again.' };
  }
}