import { MetadataRoute } from 'next';
import {
  getCategories,
  getSitemapOffers,
  getSitemapDeals,
  getSitemapArticles,
  getSitemapLegalPages,
  type SitemapRow,
} from '@/lib/queries';
import { linkableCategories, type CategorySection } from '@/lib/listing';
import { isThinCategory } from '@/lib/category-rules';
import { SITE_URL } from '@/lib/seo';

export const revalidate = 3600;

const timeOf = (value: unknown): number => {
  const time = value ? new Date(value as string).getTime() : NaN;
  return Number.isNaN(time) ? 0 : time;
};

// The last real change: an edit or a check of the terms. Never "now".
const dateOf = (row: SitemapRow): Date | undefined => {
  const time = Math.max(timeOf(row.updated_at), timeOf(row.last_checked_at));
  return time > 0 ? new Date(time) : undefined;
};

// A list page changed when the newest item on it changed.
const newest = (rows: SitemapRow[]): Date | undefined => {
  const times = rows.map((row) => dateOf(row)?.getTime()).filter((time) => time !== undefined);
  return times.length ? new Date(Math.max(...times)) : undefined;
};

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [offers, deals, articles, legalPages, categories] = await Promise.all([
    getSitemapOffers(),
    getSitemapDeals(),
    getSitemapArticles(),
    getSitemapLegalPages(),
    getCategories(),
  ]);

  // lastModified is left out when there is no real date to give.
  const entry = (path: string, priority: number, lastModified?: Date) => ({
    url: `${SITE_URL}${path}`,
    ...(lastModified && { lastModified }),
    priority,
  });

  const categoryPages = (section: CategorySection, base: string, rows: SitemapRow[]) =>
    linkableCategories(categories, section).flatMap((category) => {
      const inside = rows.filter((row) => row.category_id === category.id);
      return isThinCategory(inside.length) ? [] : [entry(`/${base}/category/${category.slug}`, 0.6, newest(inside))];
    });

  return [
    entry('', 1.0, newest([...offers, ...deals, ...articles])),
    entry('/offers', 0.9, newest(offers)),
    entry('/deals', 0.9, newest(deals)),
    entry('/blog', 0.9, newest(articles)),
    entry('/guide', 0.5),
    entry('/contact', 0.5),
    entry('/legal', 0.3),
    ...categoryPages('offers', 'offers', offers),
    ...categoryPages('deals', 'deals', deals),
    ...categoryPages('articles', 'blog', articles),
    ...offers.map((o) => entry(`/offers/${o.slug}`, 0.8, dateOf(o))),
    ...deals.map((d) => entry(`/deals/${d.slug}`, 0.8, dateOf(d))),
    ...articles.map((a) => entry(`/blog/${a.slug}`, 0.8, dateOf(a))),
    ...legalPages.map((p) => entry(`/legal/${p.slug}`, 0.3, dateOf(p))),
  ];
}
