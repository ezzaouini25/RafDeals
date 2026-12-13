import { cache } from 'react';
import pool from './db';
import { emptyDuringBuild } from './build-fallback';
import { linkableCategories } from './listing';
import { hasItemFields, notEnded } from './item-fields';
import { hasRewardFields, CARD_REWARD_FIELDS } from './reward-fields';
import { Offer, Deal, Article, FAQ, LegalPage, Comment, Subscription, HomepageCounters, Author, Category } from '@/types';

const CATEGORY_JOIN_COLUMNS = `
  c.id as category_id,
  c.name as category_name,
  c.slug as category_slug,
  c.for_offers as category_for_offers,
  c.for_deals as category_for_deals,
  c.for_articles as category_for_articles
`;

function buildCategory(row: any) {
  if (!row.category_id) return null;
  return {
    id: row.category_id,
    name: row.category_name,
    slug: row.category_slug,
    for_offers: row.category_for_offers ?? 0,
    for_deals: row.category_for_deals ?? 0,
    for_articles: row.category_for_articles ?? 0,
    is_active: 1,
    created_at: '',
    updated_at: '',
  };
}

// ============================================================
// CATEGORY QUERIES
// ============================================================

// One loader with no arguments, so React's cache() runs the SQL once per request for
// getCategories() and every getCategories(type).
export const getActiveCategories = cache(async (): Promise<Category[]> => {
  const liveOffers = await notEnded(pool, 'offers', 'o');
  const liveDeals = await notEnded(pool, 'deals', 'd');
  // has_*: whether the category holds at least one active item of that kind
  const [rows] = await pool.execute(
    `SELECT c.*,
       EXISTS (SELECT 1 FROM offers o WHERE o.category_id = c.id AND o.is_active = 1${liveOffers}) AS has_offers,
       EXISTS (SELECT 1 FROM deals d WHERE d.category_id = c.id AND d.is_active = 1${liveDeals}) AS has_deals,
       EXISTS (SELECT 1 FROM articles a WHERE a.category_id = c.id AND a.is_active = 1) AS has_articles
     FROM categories c
     WHERE c.is_active = 1
     ORDER BY c.name ASC`
  );
  return rows as Category[];
});

// Queries that feed cached (ISR) pages throw on error: Next then keeps the last good page.
// With a type, only the categories that section can link to.
export const getCategories = cache(emptyDuringBuild('categories', [], async (type?: 'offers' | 'articles' | 'deals'): Promise<Category[]> => {
  const allCategories = await getActiveCategories();
  if (!type) return allCategories;
  return linkableCategories(allCategories, type);
}));

export const getCategoryBySlug = cache(async (
  slug: string,
  type?: 'offers' | 'articles' | 'deals'
): Promise<Category | null> => {
  if (type) {
    const flag =
      type === 'offers' ? 'for_offers' :
      type === 'articles' ? 'for_articles' :
      'for_deals';
    const [rows] = await pool.execute(
      `SELECT * FROM categories WHERE slug = ? AND is_active = 1 AND ${flag} = 1`,
      [slug]
    );
    return (rows as any[])[0] || null;
  }

  const [rows] = await pool.execute(
    'SELECT * FROM categories WHERE slug = ? AND is_active = 1',
    [slug]
  );
  return (rows as any[])[0] || null;
});

export const getCategoryById = cache(async (id: number): Promise<Category | null> => {
  const [rows] = await pool.execute(
    'SELECT * FROM categories WHERE id = ? AND is_active = 1',
    [id]
  );
  return (rows as any[])[0] || null;
});

// What list pages and cards need from offers and deals. The large content column is cut
// to a prefix that is long enough for the card excerpt.
const offerCardColumns = (t: string) => `
  ${t}.id, ${t}.title, ${t}.slug, LEFT(${t}.content, 2000) AS content, ${t}.cover_image,
  ${t}.payout_amount, ${t}.pay_name, ${t}.brand_name, ${t}.country, ${t}.rating,
  ${t}.verified_date, ${t}.is_boosted, ${t}.meta_keywords, ${t}.views,
  ${t}.created_at, ${t}.updated_at
`;

// With the end date and the last check once the new columns exist
const cardColumns = async (table: 'offers' | 'deals', t: string) =>
  `${offerCardColumns(t)}${(await hasItemFields(pool, table)) ? `, ${t}.last_checked_at, ${t}.expires_at` : ''}` +
  `${(await hasRewardFields(pool, table)) ? `, ${CARD_REWARD_FIELDS.map((name) => `${t}.${name}`).join(', ')}` : ''}`;

// The same for articles: list pages never load the body.
const ARTICLE_CARD_COLUMNS = `
  a.id, a.title, a.slug, a.description, a.cover_image, a.read_time, a.views, a.is_boosted,
  a.meta_keywords, a.created_at, a.updated_at, au.name as author_name
`;

// All [offer:x] or [deal:x] embeds of an article in one query. A reference is a slug, or
// an id when it is all digits. References that match nothing are left out of the map.
async function loadByRefs(table: 'offers' | 'deals', refs: string[]): Promise<Map<string, any>> {
  const found = new Map<string, any>();
  const unique = [...new Set(refs)];
  if (unique.length === 0) return found;

  const slugs = unique.filter((ref) => !/^\d+$/.test(ref));
  const ids = unique.filter((ref) => /^\d+$/.test(ref));
  const marks = (count: number) => Array(count).fill('?').join(', ');
  const where = [
    slugs.length ? `x.slug IN (${marks(slugs.length)})` : '',
    ids.length ? `x.id IN (${marks(ids.length)})` : '',
  ].filter(Boolean).join(' OR ');

  const [rows] = await pool.execute(
    `SELECT ${await cardColumns(table, 'x')}, ${CATEGORY_JOIN_COLUMNS}
     FROM ${table} x
     LEFT JOIN categories c ON x.category_id = c.id
     WHERE x.is_active = 1 AND (${where})`,
    [...slugs, ...ids.map(Number)]
  );

  for (const row of rows as any[]) {
    const item = { ...row, category: buildCategory(row) };
    // The slug column matches without regard to case, so compare the same way.
    for (const ref of slugs) if (ref.toLowerCase() === String(row.slug).toLowerCase()) found.set(ref, item);
    for (const ref of ids) if (Number(ref) === row.id) found.set(ref, item);
  }
  return found;
}

export const getOffersByRefs = (refs: string[]): Promise<Map<string, Offer>> => loadByRefs('offers', refs);
export const getDealsByRefs = (refs: string[]): Promise<Map<string, Deal>> => loadByRefs('deals', refs);

// ============================================================
// OFFERS QUERIES - WITH AUTHOR & CATEGORY
// ============================================================

export const getFeaturedOffers = cache(emptyDuringBuild('featured offers', [], async (limit = 6): Promise<Offer[]> => {
  const [rows] = await pool.execute(
    `SELECT 
      ${await cardColumns('offers', 'o')},
      ${CATEGORY_JOIN_COLUMNS}
     FROM offers o
     LEFT JOIN authors au ON o.author_id = au.id
     LEFT JOIN categories c ON o.category_id = c.id
     WHERE o.is_active = 1${await notEnded(pool, 'offers', 'o')}
     ORDER BY o.created_at DESC
     LIMIT ${Number(limit)}`
  );

  return (rows as any[]).map(row => ({ ...row, category: buildCategory(row) })) as Offer[];
}));

export const getAllOffers = cache(emptyDuringBuild('offers', [], async (): Promise<Offer[]> => {
  const [rows] = await pool.execute(
    `SELECT 
      ${await cardColumns('offers', 'o')},
      ${CATEGORY_JOIN_COLUMNS}
     FROM offers o
     LEFT JOIN authors au ON o.author_id = au.id
     LEFT JOIN categories c ON o.category_id = c.id
     WHERE o.is_active = 1${await notEnded(pool, 'offers', 'o')}
     ORDER BY o.is_boosted DESC, o.created_at DESC`
  );
  
  return (rows as any[]).map(row => ({ ...row, category: buildCategory(row) })) as Offer[];
}));

// ============================================================
// getOfferBySlug - read only; views are counted by /api/public/track
// ============================================================

export const getOfferBySlug = cache(async (slug: string): Promise<Offer | null> => {
  const [rows] = await pool.execute(
    `SELECT 
      o.*,
      au.name as author_name,
      au.picture as author_picture,
      au.bio as author_bio,
      ${CATEGORY_JOIN_COLUMNS}
     FROM offers o
     LEFT JOIN authors au ON o.author_id = au.id
     LEFT JOIN categories c ON o.category_id = c.id
     WHERE o.slug = ? AND o.is_active = 1`,
    [slug]
  );
  
  const offers = rows as any[];
  if (offers.length === 0) return null;
  
  const offer = offers[0];
  
  return { ...offer, category: buildCategory(offer) } as Offer;
});

export const getOfferById = cache(async (id: number): Promise<Offer | null> => {
  const [rows] = await pool.execute(
    `SELECT 
      o.*,
      au.name as author_name,
      au.picture as author_picture,
      au.bio as author_bio,
      ${CATEGORY_JOIN_COLUMNS}
     FROM offers o
     LEFT JOIN authors au ON o.author_id = au.id
     LEFT JOIN categories c ON o.category_id = c.id
     WHERE o.id = ? AND o.is_active = 1`,
    [id]
  );
  
  const offers = rows as any[];
  if (offers.length === 0) return null;
  
  const offer = offers[0];
  return { ...offer, category: buildCategory(offer) } as Offer;
});

export const getOfferIdBySlug = cache(async (slug: string): Promise<number | null> => {
  const [rows] = await pool.execute(
    'SELECT id FROM offers WHERE slug = ?',
    [slug]
  );
  const offer = (rows as any[])[0];
  return offer ? offer.id : null;
});

// ============================================================
// incrementOfferClicks - WITH ANALYTICS
// ============================================================

export const incrementOfferClicks = cache(async (slug: string): Promise<void> => {
  try {
    const [rows] = await pool.execute(
      'SELECT id FROM offers WHERE slug = ?',
      [slug]
    );
    
    const offer = (rows as any[])[0];
    if (!offer) {
      console.error('❌ Offer not found for slug:', slug);
      return;
    }
    
    const offerId = offer.id;
    
    await pool.execute(
      'UPDATE offers SET clicks = clicks + 1, updated_at = updated_at WHERE id = ?',
      [offerId]
    );
    
    await pool.execute(
      `INSERT INTO analytics (content_id, type, views, clicks, date)
       VALUES (?, 'offer', 0, 1, CURDATE())
       ON DUPLICATE KEY UPDATE clicks = clicks + 1`,
      [offerId]
    );
  } catch (error) {
    console.error('❌ Error tracking click:', error);
  }
});

export const getOffersByCategorySlug = cache(async (categorySlug: string): Promise<Offer[]> => {
  const [rows] = await pool.execute(
    `SELECT 
      ${await cardColumns('offers', 'o')},
      ${CATEGORY_JOIN_COLUMNS}
     FROM offers o
     LEFT JOIN authors au ON o.author_id = au.id
     LEFT JOIN categories c ON o.category_id = c.id
     WHERE c.slug = ? AND o.is_active = 1 AND c.for_offers = 1${await notEnded(pool, 'offers', 'o')}
     ORDER BY o.is_boosted DESC, o.created_at DESC`,
    [categorySlug]
  );
  
  return (rows as any[]).map(row => ({ ...row, category: buildCategory(row) })) as Offer[];
});

export const getOffersByType = cache(async (type: string): Promise<Offer[]> => {
  const [rows] = await pool.execute(
    `SELECT 
      o.*,
      au.name as author_name,
      au.picture as author_picture,
      au.bio as author_bio,
      ${CATEGORY_JOIN_COLUMNS}
     FROM offers o
     LEFT JOIN authors au ON o.author_id = au.id
     LEFT JOIN categories c ON o.category_id = c.id
     WHERE o.type = ? AND o.is_active = 1${await notEnded(pool, 'offers', 'o')}
     ORDER BY o.is_boosted DESC, o.created_at DESC`,
    [type]
  );
  
  return (rows as any[]).map(row => ({ ...row, category: buildCategory(row) })) as Offer[];
});

// ============================================================
// ARTICLES QUERIES - WITH AUTHOR & CATEGORY
// ============================================================

export const getLatestArticles = cache(emptyDuringBuild('latest articles', [], async (limit = 6): Promise<Article[]> => {
  const [rows] = await pool.execute(
    `SELECT 
      ${ARTICLE_CARD_COLUMNS},
      ${CATEGORY_JOIN_COLUMNS}
     FROM articles a
     LEFT JOIN authors au ON a.author_id = au.id
     LEFT JOIN categories c ON a.category_id = c.id
     WHERE a.is_active = 1 
     ORDER BY a.is_boosted DESC, a.created_at DESC
     LIMIT ${Number(limit)}`
  );
  
  return (rows as any[]).map(row => ({ ...row, category: buildCategory(row) })) as Article[];
}));

export const getAllArticles = cache(emptyDuringBuild('articles', [], async (): Promise<Article[]> => {
  const [rows] = await pool.execute(
    `SELECT 
      ${ARTICLE_CARD_COLUMNS},
      ${CATEGORY_JOIN_COLUMNS}
     FROM articles a
     LEFT JOIN authors au ON a.author_id = au.id
     LEFT JOIN categories c ON a.category_id = c.id
     WHERE a.is_active = 1 
     ORDER BY a.is_boosted DESC, a.created_at DESC`
  );
  
  return (rows as any[]).map(row => ({ ...row, category: buildCategory(row) })) as Article[];
}));

// ============================================================
// getArticleBySlug - read only; views are counted by /api/public/track
// ============================================================

export const getArticleBySlug = cache(async (slug: string): Promise<Article | null> => {
  const [rows] = await pool.execute(
    `SELECT 
      a.*,
      au.name as author_name,
      au.picture as author_picture,
      au.bio as author_bio,
      ${CATEGORY_JOIN_COLUMNS}
     FROM articles a
     LEFT JOIN authors au ON a.author_id = au.id
     LEFT JOIN categories c ON a.category_id = c.id
     WHERE a.slug = ? AND a.is_active = 1`,
    [slug]
  );
  
  const articles = rows as any[];
  if (articles.length === 0) return null;
  
  const article = articles[0];
  
  return { ...article, category: buildCategory(article) } as Article;
});

export const getArticlesByCategorySlug = cache(async (categorySlug: string): Promise<Article[]> => {
  const [rows] = await pool.execute(
    `SELECT 
      ${ARTICLE_CARD_COLUMNS},
      ${CATEGORY_JOIN_COLUMNS}
     FROM articles a
     LEFT JOIN authors au ON a.author_id = au.id
     LEFT JOIN categories c ON a.category_id = c.id
     WHERE c.slug = ? AND a.is_active = 1 AND c.for_articles = 1
     ORDER BY a.is_boosted DESC, a.created_at DESC`,
    [categorySlug]
  );
  
  return (rows as any[]).map(row => ({ ...row, category: buildCategory(row) })) as Article[];
});

export const getArticlesByType = cache(async (type: string): Promise<Article[]> => {
  const [rows] = await pool.execute(
    `SELECT 
      a.*,
      au.name as author_name,
      au.picture as author_picture,
      au.bio as author_bio,
      ${CATEGORY_JOIN_COLUMNS}
     FROM articles a
     LEFT JOIN authors au ON a.author_id = au.id
     LEFT JOIN categories c ON a.category_id = c.id
     WHERE a.type = ? AND a.is_active = 1
     ORDER BY a.is_boosted DESC, a.created_at DESC`,
    [type]
  );
  
  return (rows as any[]).map(row => ({ ...row, category: buildCategory(row) })) as Article[];
});

// ============================================================
// AUTHOR QUERIES
// ============================================================

export const getAuthorById = cache(async (id: number): Promise<Author | null> => {
  const [rows] = await pool.execute(
    'SELECT id, name, picture, bio, is_active, created_at, updated_at FROM authors WHERE id = ? AND is_active = 1',
    [id]
  );
  const authors = rows as Author[];
  return authors[0] || null;
});

export const getAllAuthors = cache(async (): Promise<Author[]> => {
  const [rows] = await pool.execute(
    'SELECT id, name, picture, bio, is_active, created_at, updated_at FROM authors WHERE is_active = 1 ORDER BY name ASC'
  );
  return rows as Author[];
});

// ============================================================
// FAQ QUERIES
// ============================================================

export const getPublishedFAQs = cache(async (): Promise<FAQ[]> => {
  const [rows] = await pool.execute(
    'SELECT * FROM faqs WHERE is_published = 1 ORDER BY sort_order ASC'
  );
  return rows as FAQ[];
});

// ============================================================
// LEGAL PAGES QUERIES
// ============================================================

export const getLegalPageBySlug = cache(async (slug: string): Promise<LegalPage | null> => {
  const [rows] = await pool.execute(
    'SELECT * FROM legal_pages WHERE slug = ? AND is_published = 1',
    [slug]
  );
  const pages = rows as LegalPage[];
  return pages[0] || null;
});

export const getAllLegalPageSlugs = cache(emptyDuringBuild('legal page slugs', [], async (): Promise<{slug: string}[]> => {
  const [rows] = await pool.execute(
    'SELECT slug FROM legal_pages WHERE is_published = 1'
  );
  return rows as {slug: string}[];
}));

export const getFooterLegalPages = cache(async (): Promise<{ slug: string; title: string }[]> => {
  const [rows] = await pool.execute(
    'SELECT slug, title FROM legal_pages WHERE is_published = 1 ORDER BY id ASC'
  );
  return rows as { slug: string; title: string }[];
});

// ============================================================
// SITEMAP QUERIES
// ============================================================

export interface SitemapRow {
  slug: string;
  updated_at: string | Date | null;
  category_id?: number | null;
  last_checked_at?: string | Date | null;
}

// The check date exists only after the migration
const checkedColumn = async (table: 'offers' | 'deals') => ((await hasItemFields(pool, table)) ? ', last_checked_at' : '');

// Only what the sitemap needs. At runtime a failure throws, so the old sitemap stays.
const sitemapRows = (label: string, sql: string | (() => Promise<string>)) =>
  emptyDuringBuild(`sitemap ${label}`, [] as SitemapRow[], async (): Promise<SitemapRow[]> => {
    const [rows] = await pool.execute(typeof sql === 'string' ? sql : await sql());
    return rows as SitemapRow[];
  });

export const getSitemapOffers = sitemapRows(
  'offers',
  async () => `SELECT slug, updated_at, category_id${await checkedColumn('offers')} FROM offers WHERE is_active = 1${await notEnded(pool, 'offers')} ORDER BY is_boosted DESC, created_at DESC`
);
export const getSitemapDeals = sitemapRows(
  'deals',
  async () => `SELECT slug, updated_at, category_id${await checkedColumn('deals')} FROM deals WHERE is_active = 1${await notEnded(pool, 'deals')} ORDER BY is_boosted DESC, created_at DESC`
);
export const getSitemapArticles = sitemapRows(
  'articles',
  'SELECT slug, updated_at, category_id FROM articles WHERE is_active = 1 ORDER BY is_boosted DESC, created_at DESC'
);
export const getSitemapLegalPages = sitemapRows(
  'legal pages',
  'SELECT slug, updated_at FROM legal_pages WHERE is_published = 1'
);

// ============================================================
// COMMENTS & REVIEWS QUERIES
// ============================================================

// Feeds a cached page: it throws on error, so the old page with its comments stays.
export const getCommentsByArticleSlug = async (slug: string): Promise<Comment[]> => {
  const [articleRows] = await pool.execute(
    'SELECT id FROM articles WHERE slug = ?',
    [slug]
  );

  const articles = articleRows as any[];
  if (articles.length === 0) return [];

  const [rows] = await pool.execute(
    `SELECT id, author_name, content, rating, created_at FROM comments_testimonials 
     WHERE article_id = ? 
       AND (type = 'comment' OR type = '' OR type IS NULL)
       AND is_approved = 1 
     ORDER BY created_at DESC`,
    [articles[0].id]
  );

  return rows as Comment[];
};

export const getReviewsByOfferId = cache(async (offerId: number): Promise<Comment[]> => {
  const [rows] = await pool.execute(
    `SELECT id, author_name, content, rating, created_at FROM comments_testimonials 
     WHERE offer_id = ? AND type = 'review' AND is_approved = 1 
     ORDER BY created_at DESC`,
    [offerId]
  );
  return rows as Comment[];
});

export const addReview = async (
  offerId: number,
  data: { author_name: string; author_email: string; content: string; rating?: number }
): Promise<{ id: number }> => {
  const [result] = await pool.execute(
    `INSERT INTO comments_testimonials 
     (offer_id, type, author_name, author_email, content, rating) 
     VALUES (?, 'review', ?, ?, ?, ?)`,
    [offerId, data.author_name, data.author_email, data.content, data.rating || null]
  );

  return { id: (result as any).insertId };
};

// ============================================================
// SUBSCRIPTION QUERIES
// ============================================================

export const checkEmailExists = cache(async (email: string): Promise<boolean> => {
  const [rows] = await pool.execute(
    'SELECT id FROM subscriptions WHERE email = ?',
    [email.toLowerCase().trim()]
  );
  return (rows as any[]).length > 0;
});

export const getAllSubscriptions = cache(async (limit: number = 100): Promise<Subscription[]> => {
  const [rows] = await pool.execute(
    `SELECT * FROM subscriptions ORDER BY created_at DESC LIMIT ${Number(limit)}`    
  );
  return rows as Subscription[];
});

export const countSubscriptionsInLastHour = cache(async (
  ip_address: string,
  device_fingerprint: string
): Promise<number> => {
  const [rows] = await pool.execute(
    `SELECT COUNT(*) as count FROM subscription_logs 
     WHERE (ip_address = ? OR device_fingerprint = ?) 
       AND created_at >= NOW() - INTERVAL 1 HOUR`,
    [ip_address, device_fingerprint]
  );
  return (rows as any[])[0]?.count || 0;
});

export const checkSubscriptionBlock = cache(async (
  ip_address: string,
  device_fingerprint: string
): Promise<{ blocked: boolean; blocked_until?: string; reason?: string; remaining_seconds?: number }> => {
  try {
    const [rows] = await pool.execute(
      `SELECT blocked_until, reason 
       FROM rate_limit_blocks 
       WHERE (ip_address = ? OR device_fingerprint = ?) 
         AND blocked_until > NOW() 
         AND reason LIKE 'Subscription limit%'
       ORDER BY blocked_until DESC 
       LIMIT 1`,
      [ip_address, device_fingerprint]
    );

    const block = (rows as any[])[0];

    if (block) {
      const remainingSeconds = Math.floor((new Date(block.blocked_until).getTime() - Date.now()) / 1000);
      return {
        blocked: true,
        blocked_until: block.blocked_until,
        reason: block.reason,
        remaining_seconds: Math.max(0, remainingSeconds)
      };
    }

    return { blocked: false };

  } catch (error) {
    console.error('Error checking subscription block:', error);
    return { blocked: false };
  }
});

export const insertSubscription = async (
  email: string,
  ip_address: string,
  device_fingerprint: string
): Promise<{ id: number }> => {
  const [result] = await pool.execute(
    `INSERT INTO subscriptions (email, ip_address, device_fingerprint) 
     VALUES (?, ?, ?)`,
    [email.toLowerCase().trim(), ip_address, device_fingerprint]
  );
  return { id: (result as any).insertId };
};

export const logSubscriptionAttempt = async (
  email: string,
  ip_address: string,
  device_fingerprint: string
): Promise<void> => {
  await pool.execute(
    `INSERT INTO subscription_logs (email, ip_address, device_fingerprint) 
     VALUES (?, ?, ?)`,
    [email.toLowerCase().trim(), ip_address, device_fingerprint]
  );
};

// Approved testimonials for the homepage: only what a card shows.
export const getApprovedTestimonials = cache(emptyDuringBuild('testimonials', [], async (): Promise<any[]> => {
  const [rows] = await pool.execute(
    `SELECT id, author_name, gender, occupation, content, rating, payout_amount, payout_type, created_at
     FROM comments_testimonials
     WHERE type = 'testimonial' AND is_approved = 1
     ORDER BY created_at DESC
     LIMIT 50`
  );
  return rows as any[];
}));

// ============================================================
// HOMEPAGE COUNTERS
// ============================================================

// The numbers on the homepage are counted from the rows themselves, never typed in
export const getHomeStats = cache(emptyDuringBuild('homepage stats', null, async (): Promise<{ offers: number; deals: number; community: number } | null> => {
  const [rows] = await pool.execute(
    `SELECT
       (SELECT COUNT(*) FROM offers WHERE is_active = 1${await notEnded(pool, 'offers')}) AS offers,
       (SELECT COUNT(*) FROM deals WHERE is_active = 1${await notEnded(pool, 'deals')}) AS deals,
       (SELECT COUNT(*) FROM comments_testimonials WHERE is_approved = 1 AND type IN ('review', 'testimonial')) AS community`
  );
  const row = (rows as Array<Record<string, unknown>>)[0] ?? {};
  return { offers: Number(row.offers ?? 0), deals: Number(row.deals ?? 0), community: Number(row.community ?? 0) };
}));

export const getHomepageCounters = cache(emptyDuringBuild('homepage counters', null, async (): Promise<HomepageCounters | null> => {
  const [rows] = await pool.execute(
    'SELECT * FROM homepage_counters WHERE is_live = 1 LIMIT 1'
  );
  return (rows as HomepageCounters[])[0] || null;
}));

// ============================================================
// ADMIN USERS QUERIES
// ============================================================

export const getUserByIdentifier = cache(async (identifier: string): Promise<any | null> => {
  try {
    const [rows] = await pool.execute(
      `SELECT id, username, email, password, role, name, is_active, is_blocked, created_at 
       FROM users 
       WHERE (username = ? OR email = ?) AND is_active = 1 AND is_blocked = 0`,
      [identifier, identifier]
    );
    
    const user = (rows as any[])[0];
    return user || null;
  } catch (error) {
    console.error('Error fetching user:', error);
    return null;
  }
});

export const getUserById = cache(async (id: number): Promise<any | null> => {
  try {
    const [rows] = await pool.execute(
      `SELECT id, username, email, role, name, is_active, is_blocked, created_at 
       FROM users 
       WHERE id = ? AND is_active = 1`,
      [id]
    );
    
    const user = (rows as any[])[0];
    return user || null;
  } catch (error) {
    console.error('Error fetching user by id:', error);
    return null;
  }
});

// ============================================================
// RATE LIMITING QUERIES
// ============================================================

export const checkBlockStatus = cache(async (ip: string, device_fingerprint: string) => {
  try {
    const [rows] = await pool.execute(
      `SELECT blocked_until, reason 
       FROM rate_limit_blocks 
       WHERE (ip_address = ? OR device_fingerprint = ?) 
         AND blocked_until > NOW() 
       ORDER BY blocked_until DESC 
       LIMIT 1`,
      [ip, device_fingerprint]
    );

    const block = (rows as any[])[0];

    if (block) {
      const remainingSeconds = Math.floor((new Date(block.blocked_until).getTime() - Date.now()) / 1000);
      return {
        blocked: true,
        blocked_until: block.blocked_until,
        remaining_seconds: Math.max(0, remainingSeconds),
        reason: block.reason
      };
    }

    return { blocked: false };

  } catch (error) {
    console.error('Error checking block status:', error);
    return { blocked: false };
  }
});

// ============================================================
// GET ALL SLUGS (for generateStaticParams)
// ============================================================

export const getAllOfferSlugs = cache(async (): Promise<{ slug: string }[]> => {
  const [rows] = await pool.execute(
    'SELECT slug FROM offers WHERE is_active = 1'
  );
  return rows as { slug: string }[];
});

export const getAllArticleSlugs = cache(async (): Promise<{ slug: string }[]> => {
  const [rows] = await pool.execute(
    'SELECT slug FROM articles WHERE is_active = 1'
  );
  return rows as { slug: string }[];
});

// ============================================================
// DEALS QUERIES - WITH AUTHOR & CATEGORY
// ============================================================

export const getFeaturedDeals = cache(emptyDuringBuild('featured deals', [], async (limit = 6): Promise<Deal[]> => {
  const [rows] = await pool.execute(
    `SELECT 
      ${await cardColumns('deals', 'd')},
      ${CATEGORY_JOIN_COLUMNS}
     FROM deals d
     LEFT JOIN authors au ON d.author_id = au.id
     LEFT JOIN categories c ON d.category_id = c.id
     WHERE d.is_active = 1${await notEnded(pool, 'deals', 'd')}
     ORDER BY d.created_at DESC
     LIMIT ${Number(limit)}`
  );

  return (rows as any[]).map(row => ({ ...row, category: buildCategory(row) })) as Deal[];
}));

export const getAllDeals = cache(emptyDuringBuild('deals', [], async (): Promise<Deal[]> => {
  const [rows] = await pool.execute(
    `SELECT 
      ${await cardColumns('deals', 'd')},
      ${CATEGORY_JOIN_COLUMNS}
     FROM deals d
     LEFT JOIN authors au ON d.author_id = au.id
     LEFT JOIN categories c ON d.category_id = c.id
     WHERE d.is_active = 1${await notEnded(pool, 'deals', 'd')}
     ORDER BY d.is_boosted DESC, d.created_at DESC`
  );
  
  return (rows as any[]).map(row => ({ ...row, category: buildCategory(row) })) as Deal[];
}));

// ============================================================
// getDealBySlug - read only; views are counted by /api/public/track
// ============================================================

export const getDealBySlug = cache(async (slug: string): Promise<Deal | null> => {
  const [rows] = await pool.execute(
    `SELECT 
      d.*,
      au.name as author_name,
      au.picture as author_picture,
      au.bio as author_bio,
      ${CATEGORY_JOIN_COLUMNS}
     FROM deals d
     LEFT JOIN authors au ON d.author_id = au.id
     LEFT JOIN categories c ON d.category_id = c.id
     WHERE d.slug = ? AND d.is_active = 1`,
    [slug]
  );
  
  const deals = rows as any[];
  if (deals.length === 0) return null;
  
  const deal = deals[0];
  
  return { ...deal, category: buildCategory(deal) } as Deal;
});

export const getDealById = cache(async (id: number): Promise<Deal | null> => {
  const [rows] = await pool.execute(
    `SELECT 
      d.*,
      au.name as author_name,
      au.picture as author_picture,
      au.bio as author_bio,
      ${CATEGORY_JOIN_COLUMNS}
     FROM deals d
     LEFT JOIN authors au ON d.author_id = au.id
     LEFT JOIN categories c ON d.category_id = c.id
     WHERE d.id = ? AND d.is_active = 1`,
    [id]
  );
  
  const deals = rows as any[];
  if (deals.length === 0) return null;
  
  const deal = deals[0];
  return { ...deal, category: buildCategory(deal) } as Deal;
});

export const getDealIdBySlug = cache(async (slug: string): Promise<number | null> => {
  const [rows] = await pool.execute(
    'SELECT id FROM deals WHERE slug = ?',
    [slug]
  );
  const deal = (rows as any[])[0];
  return deal ? deal.id : null;
});

// ============================================================
// incrementDealClicks - WITH ANALYTICS
// ============================================================

export const incrementDealClicks = cache(async (slug: string): Promise<void> => {
  try {
    const [rows] = await pool.execute(
      'SELECT id FROM deals WHERE slug = ?',
      [slug]
    );
    
    const deal = (rows as any[])[0];
    if (!deal) {
      console.error('❌ Deal not found for slug:', slug);
      return;
    }
    
    const dealId = deal.id;
    
    await pool.execute(
      'UPDATE deals SET clicks = clicks + 1, updated_at = updated_at WHERE id = ?',
      [dealId]
    );
    
    await pool.execute(
      `INSERT INTO analytics (content_id, type, views, clicks, date)
       VALUES (?, 'deal', 0, 1, CURDATE())
       ON DUPLICATE KEY UPDATE clicks = clicks + 1`,
      [dealId]
    );
  } catch (error) {
    console.error('❌ Error tracking deal click:', error);
  }
});

export const getDealsByCategorySlug = cache(async (categorySlug: string): Promise<Deal[]> => {
  const [rows] = await pool.execute(
    `SELECT 
      ${await cardColumns('deals', 'd')},
      ${CATEGORY_JOIN_COLUMNS}
     FROM deals d
     LEFT JOIN authors au ON d.author_id = au.id
     LEFT JOIN categories c ON d.category_id = c.id
     WHERE c.slug = ? AND d.is_active = 1 AND c.for_deals = 1${await notEnded(pool, 'deals', 'd')}
     ORDER BY d.is_boosted DESC, d.created_at DESC`,
    [categorySlug]
  );
  
  return (rows as any[]).map(row => ({ ...row, category: buildCategory(row) })) as Deal[];
});

export const getAllDealSlugs = cache(async (): Promise<{ slug: string }[]> => {
  const [rows] = await pool.execute(
    'SELECT slug FROM deals WHERE is_active = 1'
  );
  return rows as { slug: string }[];
});

export const getReviewsByDealId = cache(async (dealId: number): Promise<Comment[]> => {
  const [rows] = await pool.execute(
    `SELECT id, author_name, content, rating, created_at FROM comments_testimonials 
     WHERE deal_id = ? AND type = 'review' AND is_approved = 1 
     ORDER BY created_at DESC`,
    [dealId]
  );
  return rows as Comment[];
});

export const addDealReview = async (
  dealId: number,
  data: { author_name: string; author_email: string; content: string; rating?: number }
): Promise<{ id: number }> => {
  const [result] = await pool.execute(
    `INSERT INTO comments_testimonials 
     (deal_id, type, author_name, author_email, content, rating) 
     VALUES (?, 'review', ?, ?, ?, ?)`,
    [dealId, data.author_name, data.author_email, data.content, data.rating || null]
  );

  return { id: (result as any).insertId };
};
// ============================================================
// RELATED ITEMS
// ============================================================

const CARD_FROM = (table: string, alias: string) =>
  `FROM ${table} ${alias} LEFT JOIN categories c ON ${alias}.category_id = c.id`;

const withCategory = (rows: unknown) =>
  (rows as any[]).map((row) => ({ ...row, category: buildCategory(row) }));

// `type` is undefined when the table has no such column; related offers then ignore it.
export const getRelatedOffers = async (id: number, type?: string | null): Promise<Offer[]> => {
  const sameType = type === undefined ? '' : type === null ? 'AND o.type IS NULL' : 'AND o.type = ?';
  const [rows] = await pool.execute(
    `SELECT ${await cardColumns('offers', 'o')}, ${CATEGORY_JOIN_COLUMNS}
     ${CARD_FROM('offers', 'o')}
     WHERE o.id <> ? AND o.is_active = 1 ${sameType}${await notEnded(pool, 'offers', 'o')}
     ORDER BY o.is_boosted DESC, o.created_at DESC
     LIMIT 3`,
    type ? [id, type] : [id]
  );
  return withCategory(rows) as Offer[];
};

export const getRelatedDeals = async (id: number): Promise<Deal[]> => {
  const [rows] = await pool.execute(
    `SELECT ${await cardColumns('deals', 'd')}, ${CATEGORY_JOIN_COLUMNS}
     ${CARD_FROM('deals', 'd')}
     WHERE d.id <> ? AND d.is_active = 1${await notEnded(pool, 'deals', 'd')}
     ORDER BY d.is_boosted DESC, d.created_at DESC
     LIMIT 3`,
    [id]
  );
  return withCategory(rows) as Deal[];
};

// A user's word as a LIKE pattern that matches it literally.
const containing = (word: string) => `%${word.replace(/[\\%_]/g, '\\$&')}%`;

const COMMON_WORDS = new Set([
  'with', 'this', 'from', 'your', 'about', 'guide', 'online', 'earn', 'money', 'free', 'best', 'complete',
]);

// The words of an article's title and description that are worth matching on.
function topicWords(article: { title: string; description?: string | null }): string[] {
  const words = `${article.title} ${article.description || ''}`
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .split(/\s+/)
    .filter((word) => word.length > 3 && !COMMON_WORDS.has(word));
  return [...new Set(words)].slice(0, 8);
}

// Ranks by the number of shared words, then in the usual list order.
function bySharedWords(columns: string[], words: string[], alias: string) {
  const order = `${alias}.is_boosted DESC, ${alias}.created_at DESC`;
  if (words.length === 0) return { order, params: [] as string[] };
  const score = words
    .map(() => `COALESCE(${columns.map((column) => `${column} LIKE ?`).join(' OR ')}, 0)`)
    .join(' + ');
  return {
    order: `(${score}) DESC, ${order}`,
    params: words.flatMap((word) => columns.map(() => containing(word))),
  };
}

export const getRelatedForArticle = async (
  article: { id: number; title: string; description?: string | null }
): Promise<{ articles: Article[]; offers: Offer[]; deals: Deal[] }> => {
  const words = topicWords(article);
  const forArticles = bySharedWords(['a.title', 'a.description'], words, 'a');
  const forOffers = bySharedWords(['o.title'], words, 'o');
  const forDeals = bySharedWords(['d.title'], words, 'd');
  const liveOffers = await notEnded(pool, 'offers', 'o');
  const liveDeals = await notEnded(pool, 'deals', 'd');

  const [[articles], [offers], [deals]] = await Promise.all([
    pool.execute(
      `SELECT ${ARTICLE_CARD_COLUMNS}, ${CATEGORY_JOIN_COLUMNS}
       ${CARD_FROM('articles', 'a')}
       LEFT JOIN authors au ON a.author_id = au.id
       WHERE a.id <> ? AND a.is_active = 1
       ORDER BY ${forArticles.order}
       LIMIT 3`,
      [article.id, ...forArticles.params]
    ),
    pool.execute(
      `SELECT ${await cardColumns('offers', 'o')}, ${CATEGORY_JOIN_COLUMNS}
       ${CARD_FROM('offers', 'o')}
       WHERE o.is_active = 1${liveOffers}
       ORDER BY ${forOffers.order}
       LIMIT 3`,
      forOffers.params
    ),
    pool.execute(
      `SELECT ${await cardColumns('deals', 'd')}, ${CATEGORY_JOIN_COLUMNS}
       ${CARD_FROM('deals', 'd')}
       WHERE d.is_active = 1${liveDeals}
       ORDER BY ${forDeals.order}
       LIMIT 3`,
      forDeals.params
    ),
  ]);

  return {
    articles: withCategory(articles) as Article[],
    offers: withCategory(offers) as Offer[],
    deals: withCategory(deals) as Deal[],
  };
};

// ============================================================
// SITE SEARCH
// ============================================================

const SEARCH_LIMIT = 20;

// The whole phrase is matched against the short fields; each word of two letters or more
// is also matched against the body. Spaces become "-" when matching slugs.
export const searchContent = async (
  query: string
): Promise<{ articles: Article[]; offers: Offer[]; deals: Deal[] }> => {
  const phrase = query.trim().slice(0, 100);
  if (!phrase) return { articles: [], offers: [], deals: [] };
  const words = [...new Set(phrase.split(/\s+/).filter((word) => word.length > 1))].slice(0, 8);

  const where = (alias: string, fields: string[]) => {
    const clauses: string[] = [];
    const params: string[] = [];
    const add = (term: string, columns: string[]) => {
      clauses.push(...columns.map((column) => `${column} LIKE ?`), `${alias}.slug LIKE ?`);
      params.push(...columns.map(() => containing(term)), containing(term.replace(/\s+/g, '-')));
    };
    add(phrase, fields);
    for (const word of words) add(word, [...fields, `${alias}.content`]);
    return { sql: `(${clauses.join(' OR ')})`, params };
  };

  const run = async (table: 'articles' | 'offers' | 'deals', alias: string, columns: string, fields: string[], join = '') => {
    const match = where(alias, fields);
    const live = table === 'offers' || table === 'deals' ? await notEnded(pool, table, alias) : '';
    const [rows] = await pool.execute(
      `SELECT ${columns}, ${CATEGORY_JOIN_COLUMNS}
       ${CARD_FROM(table, alias)} ${join}
       WHERE ${alias}.is_active = 1${live} AND ${match.sql}
       ORDER BY ${alias}.is_boosted DESC, ${alias}.created_at DESC
       LIMIT ${SEARCH_LIMIT}`,
      match.params
    );
    return withCategory(rows);
  };

  const [articles, offers, deals] = await Promise.all([
    run('articles', 'a', ARTICLE_CARD_COLUMNS, ['a.title', 'a.description', 'a.meta_keywords', 'c.name'],
      'LEFT JOIN authors au ON a.author_id = au.id'),
    run('offers', 'o', await cardColumns('offers', 'o'), ['o.title', 'o.meta_keywords', 'o.payout_amount']),
    run('deals', 'd', await cardColumns('deals', 'd'), ['d.title', 'd.meta_keywords', 'c.name']),
  ]);

  return { articles: articles as Article[], offers: offers as Offer[], deals: deals as Deal[] };
};
