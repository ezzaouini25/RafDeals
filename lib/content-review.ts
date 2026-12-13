// What a create or an edit of an offer, deal or article may set about publishing. An editor's
// item is never public before an owner or admin has approved it, whatever the browser sends.
import type { SignedInAdmin } from './admin-guard';
import { hasReviewColumns, type ContentTable } from './schema';

type Author = Pick<SignedInAdmin, 'id' | 'can'>;
type Db = Parameters<typeof hasReviewColumns>[0];
export type Column = [name: string, value: string | number | null];

// The publishing values of a new item, and the columns to add to its INSERT
export async function creationValues(
  db: Db,
  user: Author,
  table: ContentTable,
  wants: { active: boolean; boosted: boolean },
) {
  const publisher = user.can('content.publish');
  const active = publisher && wants.active ? 1 : 0;
  const boosted = publisher && wants.boosted ? 1 : 0;
  const extra: Column[] = (await hasReviewColumns(db, table))
    ? [
        ['created_by', user.id],
        ['review_status', publisher ? (active ? 'approved' : 'draft') : 'pending'],
      ]
    : [];
  return { active, boosted, extra };
}

// A score or a view count is set only by an account that may publish. For anyone else a new
// item starts with no score and no views, whatever the browser sends.
export const COUNT_COLUMNS = ['rating', 'views', 'clicks'] as const;
export function startingCounts<R, V>(user: Pick<Author, 'can'>, wants: { rating?: R; views?: V }) {
  const trusted = user.can('content.publish');
  return {
    rating: trusted ? (wants.rating ?? null) : null,
    views: trusted ? (wants.views ?? 0) : 0,
  };
}

export const isOwnDraft = (user: Pick<Author, 'id'>, item: any) =>
  !item.is_active && item.created_by === user.id && (item.review_status === 'draft' || item.review_status === 'pending');

// May this account change this existing item?
export const mayEdit = (user: Author, item: any) =>
  user.can('content.publish') || (user.can('content.edit_own_draft') && isOwnDraft(user, item));

// Changes to the SET list of an UPDATE, so that publishing state follows the account:
// publishing approves the item; an editor's change keeps it unpublished and waiting.
export async function applyReviewRules(
  db: Db,
  user: Author,
  table: ContentTable,
  updates: string[],
  values: unknown[],
) {
  const drop = (column: string) => {
    const at = updates.indexOf(`${column} = ?`);
    if (at < 0) return undefined;
    updates.splice(at, 1);
    return values.splice(at, 1)[0];
  };
  const add = (column: string, value: unknown) => {
    updates.push(`${column} = ?`);
    values.push(value);
  };
  const reviewed = await hasReviewColumns(db, table);

  if (!user.can('content.publish')) {
    drop('is_active');
    drop('is_boosted');
    for (const column of COUNT_COLUMNS) drop(column);
    add('is_active', 0);
    if (reviewed) add('review_status', 'pending');
    return;
  }
  const active = drop('is_active');
  if (active === undefined) return;
  add('is_active', active);
  if (reviewed && Number(active) === 1) {
    add('review_status', 'approved');
    add('review_note', null);
  }
}

export const CONTENT_TYPES = { offer: 'offers', deal: 'deals', article: 'articles' } as const;
export type ContentType = keyof typeof CONTENT_TYPES;

// The items an account created, newest first, with their review status
export async function ownItems(db: Db & { execute(sql: string, values: number[]): Promise<unknown> }, userId: number) {
  const items: any[] = [];
  for (const [type, table] of Object.entries(CONTENT_TYPES)) {
    if (!(await hasReviewColumns(db, table))) continue;
    const [rows] = (await db.execute(
      `SELECT id, title, is_active, review_status, review_note, created_at FROM ${table}
       WHERE created_by = ? ORDER BY created_at DESC LIMIT 100`,
      [userId],
    )) as [any[]];
    items.push(...rows.map((row) => ({ ...row, type })));
  }
  return items.sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
}
