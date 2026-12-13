// Data and logic for the listing pages. The card shapes are what the browser receives:
// nothing a card or a filter does not use.
import type { Article, Category, Offer } from '@/types';
import { CARD_REWARD_FIELDS } from './reward-fields';
import { dayOf, hasEnded } from './item-terms';

export type CardCategory = Pick<Category, 'name' | 'slug'> | null;

export type ArticleCardData = Pick<
  Article,
  | 'id' | 'title' | 'slug' | 'description' | 'cover_image' | 'read_time' | 'views'
  | 'created_at' | 'meta_keywords' | 'category_name' | 'category_slug' | 'rating'
// slug is null when the category has no blog page
> & { category: { name: string; slug: string | null } | null };

// Offers and deals have the same card. `content` is a short plain-text excerpt here.
export type OfferCardData = Pick<
  Offer,
  | 'id' | 'title' | 'slug' | 'content' | 'brand_name' | 'pay_name' | 'payout_amount' | 'rating'
  | 'cover_image' | 'is_boosted' | 'verified_date' | 'country' | 'category_name' | 'views'
  | 'created_at' | 'meta_keywords'
> & Partial<Pick<Offer, (typeof CARD_REWARD_FIELDS)[number] | 'expires_at' | 'last_checked_at'>> & { ended?: boolean; category: CardCategory };

// The cards show 100 characters and add "..." when there is more, so keep 101.
export function excerpt(html: string | null | undefined): string | null {
  if (!html) return null;
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/<[^>]*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 101);
}

const cardCategory = (category: any): CardCategory =>
  category ? { name: category.name, slug: category.slug } : null;

export type CategorySection = 'offers' | 'deals' | 'articles';

// Category pages that were removed and now redirect (see next.config.ts)
export const REMOVED_CATEGORIES: Partial<Record<CategorySection, string[]>> = { articles: ['guides'] };

// A section has a page for a category only when the category is flagged for it. Card
// data that was already checked has no flag left, so a missing flag passes.
export function categoryLinkSlug(category: any, section: CategorySection): string | null {
  if (!category?.slug || REMOVED_CATEGORIES[section]?.includes(category.slug)) return null;
  const flag = category[`for_${section}`];
  return flag === undefined || Number(flag) === 1 ? category.slug : null;
}

// Menus and lists link a category only when it is flagged for the section and has at
// least one active item there (the has_* columns come from getActiveCategories).
export function linkableCategories<T>(categories: T[], section: CategorySection): T[] {
  return categories.filter(
    (c: any) => Number(c[`for_${section}`]) === 1 && Number(c[`has_${section}`]) === 1 && !REMOVED_CATEGORIES[section]?.includes(c.slug),
  );
}

export function toArticleCard(row: any): ArticleCardData {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    description: row.description,
    cover_image: row.cover_image,
    read_time: row.read_time,
    views: row.views,
    created_at: row.created_at,
    meta_keywords: row.meta_keywords,
    category_name: row.category_name,
    category_slug: row.category ? categoryLinkSlug(row.category, 'articles') : row.category_slug,
    rating: row.rating,
    category: row.category
      ? { name: row.category.name, slug: categoryLinkSlug(row.category, 'articles') }
      : null,
  };
}

export function toOfferCard(row: any): OfferCardData {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    content: excerpt(row.content),
    brand_name: row.brand_name,
    pay_name: row.pay_name,
    payout_amount: row.payout_amount,
    rating: row.rating,
    cover_image: row.cover_image,
    is_boosted: row.is_boosted,
    // Days are plain text from here on: a Date would be read in the visitor's time zone.
    verified_date: dayOf(row.verified_date),
    // Present only once the new columns exist. `ended` is decided here, on the server, so the
    // browser shows the same as the server even when midnight passes in between.
    ...('last_checked_at' in row
      ? { last_checked_at: dayOf(row.last_checked_at), expires_at: dayOf(row.expires_at), ended: hasEnded(row) }
      : {}),
    // Present only once docs/migrations/2026-12-reward-payment-fields.sql has been run
    ...('reward_type' in row
      ? Object.fromEntries(CARD_REWARD_FIELDS.map((name) => [name, row[name] ?? null]))
      : {}),
    country: row.country,
    category_name: row.category_name,
    views: row.views,
    created_at: row.created_at,
    meta_keywords: row.meta_keywords,
    category: cardCategory(row.category),
  };
}

// The homepage blog slider
export function toBlogSlide(row: any) {
  return {
    slug: row.slug as string,
    title: row.title as string,
    excerpt: (row.description ?? null) as string | null,
    cover_image: (row.cover_image ?? null) as string | null,
    created_at: row.created_at as string,
    category: (row.category_name ?? null) as string | null,
    author_name: (row.author_name ?? null) as string | null,
  };
}

export type BlogSlide = ReturnType<typeof toBlogSlide>;

export interface ListingParams {
  search: string;
  category: string;
  sort: string;
  page: number;
}

export function readListingParams(params: { get(name: string): string | null }): ListingParams {
  return {
    search: params.get('search') || '',
    category: params.get('category') || 'all',
    sort: params.get('sort') || 'newest',
    page: Math.max(1, parseInt(params.get('page') || '1', 10) || 1),
  };
}

interface ListingItem {
  title: string;
  description?: string | null;
  meta_keywords?: string | null;
  created_at: string;
  views?: number | null;
  rating?: number | null;
  payout_amount?: string | null;
  category?: { slug: string | null } | null;
}

const payoutValue = (payout: string | null | undefined) => {
  const match = payout?.match(/[\d.]+/);
  return match ? parseFloat(match[0]) : 0;
};

const time = (item: ListingItem) => new Date(item.created_at).getTime();

const SORTS: Record<string, (a: ListingItem, b: ListingItem) => number> = {
  newest: (a, b) => time(b) - time(a),
  oldest: (a, b) => time(a) - time(b),
  popular: (a, b) => (b.views || 0) - (a.views || 0),
  'highest-rated': (a, b) => (b.rating || 0) - (a.rating || 0),
  'price-high': (a, b) => payoutValue(b.payout_amount) - payoutValue(a.payout_amount),
  'price-low': (a, b) => payoutValue(a.payout_amount) - payoutValue(b.payout_amount),
};

export function filterListing<T extends ListingItem>(
  items: T[],
  params: ListingParams,
  { searchKeywords = false, perPage = 9 }: { searchKeywords?: boolean; perPage?: number } = {}
) {
  const query = params.search.toLowerCase();
  let matches = items.filter((item) => {
    if (params.category !== 'all' && item.category?.slug !== params.category) return false;
    if (!query) return true;
    const fields = [item.title, item.description, searchKeywords ? item.meta_keywords : null];
    return fields.some((field) => (field || '').toLowerCase().includes(query));
  });
  const compare = SORTS[params.sort];
  if (compare) matches = [...matches].sort(compare);

  const start = (params.page - 1) * perPage;
  return {
    total: matches.length,
    totalPages: Math.ceil(matches.length / perPage),
    visible: matches.slice(start, start + perPage),
  };
}
