// Every number on the admin dashboard, and where it comes from.
//
// Views and clicks come from the `analytics` table: one row per item and day, written by
// the view beacon (/api/public/track) and the two click endpoints. Click buttons exist on
// offers and deals only, so articles have no clicks and no click-through rate.

import { hasAuditLog, hasReviewColumns, type ContentTable } from './schema';
import type { Permission } from './permissions';

// The caller's database pool
interface Db {
  execute(sql: string, params?: (string | number)[]): Promise<unknown>;
}

export type Kind = 'offer' | 'deal' | 'article';

const TABLES: Record<Kind, ContentTable> = { offer: 'offers', deal: 'deals', article: 'articles' };
const KINDS: Kind[] = ['offer', 'deal', 'article'];

export interface Stat {
  total: number;
  thisWeek: number; // the last 7 days
  lastWeek: number; // the 7 days before those
  change: { percent: number | null; isUp: boolean }; // null: nothing earlier to compare with
}

export interface Day {
  date: string;
  views: number;
  clicks: number;
}

export interface RankedItem {
  id: number;
  kind: Kind;
  title: string;
  cover_image?: string | null;
  views: number;
  clicks: number;
}

export interface Period {
  views: number;
  clicks: number;
  clickRate: number | null; // clicks per 100 views of offers and deals
}

export interface Traffic {
  days: Day[]; // the last 30 days, all kinds together
  last7: Period;
  last30: Period;
  topViews: RankedItem[];
  topClicks: RankedItem[];
  quiet: { total: number; items: RankedItem[] }; // active items without a view in 30 days
}

type Row = Record<string, any>;
type Top = { today: RankedItem[]; week: RankedItem[]; allTime: RankedItem[] };

const rows = async (db: Db, sql: string, params?: (string | number)[]): Promise<Row[]> => {
  const [found] = (await db.execute(sql, params)) as [Row[]];
  return found;
};
const number = (value: unknown) => Number(value ?? 0) || 0;

// 'deals' was written by older code
const kindOf = (type: unknown): Kind | null =>
  type === 'offer' || type === 'article' ? type : type === 'deal' || type === 'deals' ? 'deal' : null;

export function stat(row: Row | undefined): Stat {
  const thisWeek = number(row?.recent);
  const lastWeek = number(row?.earlier);
  const percent = lastWeek === 0 ? null : Math.round(((thisWeek - lastWeek) / lastWeek) * 100);
  return { total: number(row?.total), thisWeek, lastWeek, change: { percent, isUp: thisWeek >= lastWeek } };
}

// The last `count` days, ending today, as the database counts days
export function dayList(today: string, count: number): string[] {
  const end = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) => new Date(end - (count - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}

const COUNTS = `COUNT(*) AS total,
  SUM(created_at >= NOW() - INTERVAL 7 DAY) AS recent,
  SUM(created_at >= NOW() - INTERVAL 14 DAY AND created_at < NOW() - INTERVAL 7 DAY) AS earlier`;

const MEMBER_KIND = `CASE WHEN type = 'review' THEN 'review' WHEN type = 'testimonial' THEN 'testimonial'
  WHEN type = 'comment' OR type IS NULL OR type = '' THEN 'comment' ELSE 'other' END`;

const clickRate = (views: number, clicks: number) => (views > 0 ? Math.round((clicks / views) * 1000) / 10 : null);

// Without the analytics table there are totals only
async function statistics(db: Db) {
  try {
    const daily = await rows(
      db,
      `SELECT DATE_FORMAT(date, '%Y-%m-%d') AS d, type, SUM(views) AS views, SUM(clicks) AS clicks
       FROM analytics WHERE date >= CURDATE() - INTERVAL 89 DAY GROUP BY d, type`,
    );
    const items = await rows(
      db,
      `SELECT type, content_id,
         SUM(IF(date = CURDATE(), views, 0)) AS v1, SUM(IF(date = CURDATE(), clicks, 0)) AS c1,
         SUM(IF(date >= CURDATE() - INTERVAL 6 DAY, views, 0)) AS v7, SUM(IF(date >= CURDATE() - INTERVAL 6 DAY, clicks, 0)) AS c7,
         SUM(IF(date >= CURDATE() - INTERVAL 29 DAY, views, 0)) AS v30, SUM(IF(date >= CURDATE() - INTERVAL 29 DAY, clicks, 0)) AS c30,
         SUM(views) AS va, SUM(clicks) AS ca
       FROM analytics GROUP BY type, content_id`,
    );
    return { daily, items };
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'ER_NO_SUCH_TABLE' || code === 'ER_BAD_FIELD_ERROR') return null;
    throw error;
  }
}

// The numbers that may be a minute old (the route caches them)
export async function loadNumbers(db: Db, days: number) {
  const today = String((await rows(db, "SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today"))[0]?.today ?? '')
    || new Date().toISOString().slice(0, 10);
  const range = dayList(today, days);

  // Totals: published items, and approved reviews, comments and testimonials
  const content = {} as Record<Kind, Stat>;
  const published = {} as Record<Kind, Row[]>;
  for (const kind of KINDS) {
    content[kind] = stat((await rows(db, `SELECT ${COUNTS} FROM ${TABLES[kind]} WHERE is_active = 1`))[0]);
    published[kind] = await rows(db, `SELECT id, title, cover_image FROM ${TABLES[kind]} WHERE is_active = 1`);
  }
  const subscribers = stat((await rows(db, `SELECT ${COUNTS} FROM subscriptions`))[0]);
  const contacts = stat((await rows(db, `SELECT ${COUNTS} FROM contact_messages`))[0]);
  const members = await rows(
    db,
    `SELECT ${MEMBER_KIND} AS kind, ${COUNTS} FROM comments_testimonials WHERE is_approved = 1 GROUP BY kind`,
  );
  const member = (kind: string) => stat(members.find((row) => row.kind === kind));

  // New rows per day, for the small charts on the cards
  const perDay = (found: Row[]) =>
    range.map((date) => ({ date, views: number(found.find((row) => row.d === date)?.n) }));
  const since = `created_at >= CURDATE() - INTERVAL ${days - 1} DAY`;
  const created = (table: string) =>
    rows(db, `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, COUNT(*) AS n FROM ${table} WHERE ${since} GROUP BY d`);
  const newSubscribers = await created('subscriptions');
  const newContacts = await created('contact_messages');
  const newMembers = await rows(
    db,
    `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, ${MEMBER_KIND} AS kind, COUNT(*) AS n
     FROM comments_testimonials WHERE is_approved = 1 AND ${since} GROUP BY d, kind`,
  );
  const memberDays = (kind: string) => perDay(newMembers.filter((row) => row.kind === kind));

  const found = await statistics(db);

  const series = (dates: string[], kinds: Kind[]): Day[] => {
    const sums = new Map(dates.map((date) => [date, { date, views: 0, clicks: 0 }]));
    for (const row of found?.daily ?? []) {
      const kind = kindOf(row.type);
      const day = sums.get(row.d);
      if (!day || !kind || !kinds.includes(kind)) continue;
      day.views += number(row.views);
      if (kind !== 'article') day.clicks += number(row.clicks);
    }
    return [...sums.values()];
  };

  // Views and clicks per published item for one period
  const ranked = (views: string, clicks: string, kinds: Kind[]): RankedItem[] => {
    const sums = new Map<string, { views: number; clicks: number }>();
    for (const row of found?.items ?? []) {
      const kind = kindOf(row.type);
      if (!kind) continue;
      const key = `${kind}:${row.content_id}`;
      const sum = sums.get(key) ?? { views: 0, clicks: 0 };
      sums.set(key, { views: sum.views + number(row[views]), clicks: sum.clicks + number(row[clicks]) });
    }
    return kinds.flatMap((kind) =>
      published[kind].map((item) => ({
        id: number(item.id),
        kind,
        title: String(item.title ?? ''),
        cover_image: item.cover_image ?? null,
        ...(sums.get(`${kind}:${item.id}`) ?? { views: 0, clicks: 0 }),
      })),
    );
  };

  // An item nobody has seen is not a "top" item
  const best = (list: RankedItem[], by: 'views' | 'clicks', count: number) => {
    const other = by === 'views' ? 'clicks' : 'views';
    return list
      .filter((item) => item[by] > 0)
      .sort((a, b) => b[by] - a[by] || b[other] - a[other])
      .slice(0, count);
  };

  const leaders = (kind: Kind): Top => ({
    today: best(ranked('v1', 'c1', [kind]), 'views', 3),
    week: best(ranked('v7', 'c7', [kind]), 'views', 3),
    allTime: best(ranked('va', 'ca', [kind]), 'views', 3),
  });

  let traffic: Traffic | null = null;
  if (found) {
    const month = dayList(today, 30);
    const all = series(month, KINDS);
    const sellable = series(month, ['offer', 'deal']);
    const period = (length: number): Period => {
      const sum = (list: Day[], key: 'views' | 'clicks') => list.slice(-length).reduce((total, day) => total + day[key], 0);
      const clicks = sum(sellable, 'clicks');
      return { views: sum(all, 'views'), clicks, clickRate: clickRate(sum(sellable, 'views'), clicks) };
    };
    const thirty = ranked('v30', 'c30', KINDS);
    const quiet = thirty.filter((item) => item.views === 0);
    traffic = {
      days: all,
      last7: period(7),
      last30: period(30),
      topViews: best(thirty, 'views', 10),
      topClicks: best(thirty, 'clicks', 10),
      quiet: { total: quiet.length, items: quiet.slice(0, 10) },
    };
  }

  const charts = (kind: Kind) => (found ? series(range, [kind]) : []);
  const compared = (kind: Kind) => (found ? series(dayList(today, 60), [kind]) : []);

  return {
    articles: content.article,
    offers: content.offer,
    deals: content.deal,
    subscribers,
    reviews: member('review'),
    comments: member('comment'),
    testimonials: member('testimonial'),
    contacts,

    weeklyOffers: charts('offer'),
    weeklyDeals: charts('deal'),
    weeklyArticles: charts('article'),
    weeklySubscribers: perDay(newSubscribers),
    weeklyReviews: memberDays('review'),
    weeklyComments: memberDays('comment'),
    weeklyTestimonials: memberDays('testimonial'),
    weeklyContacts: perDay(newContacts),

    compareOffers: compared('offer'),
    compareDeals: compared('deal'),

    topArticles: leaders('article'),
    topOffers: leaders('offer'),
    topDeals: leaders('deal'),

    traffic,
  };
}

interface Viewer {
  rolesActive: boolean;
  can(permission: Permission): boolean;
}

// What is waiting, the latest messages and the latest actions: read fresh every time, and
// only the parts this account may see. null means "not for this account".
export async function loadWaiting(db: Db, viewer: Viewer) {
  const count = async (sql: string) => number((await rows(db, sql))[0]?.total);

  let items: number | null = null;
  if (viewer.rolesActive && viewer.can('content.publish')) {
    for (const kind of KINDS) {
      if (!(await hasReviewColumns(db, TABLES[kind]))) continue;
      items = (items ?? 0) + (await count(`SELECT COUNT(*) AS total FROM ${TABLES[kind]} WHERE review_status = 'pending'`));
    }
  }

  let reviews: number | null = null;
  let testimonials: number | null = null;
  let comments: number | null = null;
  if (viewer.can('moderation.manage')) {
    const pending = await rows(
      db,
      `SELECT ${MEMBER_KIND} AS kind, COUNT(*) AS total FROM comments_testimonials
       WHERE COALESCE(is_approved, 0) = 0 GROUP BY kind`,
    );
    const of = (kind: string) => number(pending.find((row) => row.kind === kind)?.total);
    [reviews, testimonials, comments] = [of('review'), of('testimonial'), of('comment')];
  }

  let messages: number | null = null;
  let contactMessages: Row[] = [];
  if (viewer.can('contacts.manage')) {
    messages = await count('SELECT COUNT(*) AS total FROM contact_messages WHERE is_read = 0');
    contactMessages = await rows(
      db,
      'SELECT id, name, email, subject, message, created_at FROM contact_messages ORDER BY id DESC LIMIT 4',
    );
  }

  let activity: { ready: boolean; rows: Row[] } | null = null;
  if (viewer.can('activity.read')) {
    const ready = viewer.rolesActive && (await hasAuditLog(db));
    activity = {
      ready,
      rows: ready
        ? await rows(
            db,
            `SELECT id, username, role, action, entity_type, entity_id, summary, created_at
             FROM admin_audit_log ORDER BY id DESC LIMIT 10`,
          )
        : [],
    };
  }

  return { waiting: { items, reviews, testimonials, comments, messages }, contactMessages, activity };
}
