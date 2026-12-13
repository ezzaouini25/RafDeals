// The optional "terms we checked" fields of offers and deals. No database here, so the
// admin forms and the public pages can use it too.

import { formatDate, formatMonthYear, todayUtc } from './format';

export const ITEM_FIELDS = ['expires_at', 'requirements', 'cost_note', 'last_checked_at', 'checked_by'] as const;
export type ItemField = (typeof ITEM_FIELDS)[number];

const DATE_FIELDS: ItemField[] = ['expires_at', 'last_checked_at'];
const MAX_LENGTH: Partial<Record<ItemField, number>> = { requirements: 5000, cost_note: 255, checked_by: 100 };
const LABELS: Record<ItemField, string> = {
  expires_at: 'End date',
  requirements: 'Requirements',
  cost_note: 'Cost note',
  last_checked_at: 'Last checked',
  checked_by: 'Checked by',
};

// A DATE column as "YYYY-MM-DD". The database driver gives a Date at local midnight,
// so the local parts are read; text keeps its own first ten characters. This runs on the
// server. A card is turned into day text there (toOfferCard), because a Date that reached
// the browser would be read in the visitor's time zone.
export function dayOf(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const two = (n: number) => String(n).padStart(2, '0');
    return `${value.getFullYear()}-${two(value.getMonth() + 1)}-${two(value.getDate())}`;
  }
  const match = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

// "December 1, 2026", the same day in every time zone
export function formatDay(value: unknown): string | null {
  const day = dayOf(value);
  if (!day) return null;
  const text = formatDate(day);
  return text === 'N/A' ? null : text;
}

// The offer is good up to and including its end date. A card made on the server carries
// its own answer ("ended"), so the browser shows what the server showed even when midnight
// passed in between.
export function hasEnded(item: object, today = todayUtc()): boolean {
  const decided = (item as { ended?: unknown }).ended;
  if (typeof decided === 'boolean') return decided;
  const end = dayOf((item as { expires_at?: unknown }).expires_at);
  return end !== null && end < today;
}

// True when the row came from a table that has the new columns
export const hasTermColumns = (item: object): boolean => 'last_checked_at' in item;

// The date shown next to "Verified". It must be a day somebody really checked: the last
// check, else the entered verification date, else nothing. Never the publish date.
export function verifiedDay(item: { verified_date?: string | null; last_checked_at?: unknown }): string | null {
  return formatDay(item.last_checked_at) ?? (item.verified_date ? formatDate(item.verified_date) : null);
}

// What a card may say: that the item ended, or the month of a real check, or nothing
export function cardCheck(item: object): { ended: boolean; month: string | null } {
  if (hasEnded(item)) return { ended: true, month: null };
  const { last_checked_at, verified_date } = item as { last_checked_at?: unknown; verified_date?: unknown };
  const day = dayOf(last_checked_at) ?? dayOf(verified_date);
  return { ended: false, month: day ? formatMonthYear(day) : null };
}

const isRealDay = (text: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) && new Date(`${text}T00:00:00Z`).toISOString?.().slice(0, 10) === text;

// Reads the fields that a form sent. A field that was not sent is left out, an empty one is NULL.
export function readItemFields(form: { get(name: string): unknown }):
  | { error: string }
  | { error?: undefined; values: [ItemField, string | null][] } {
  const values: [ItemField, string | null][] = [];
  for (const name of ITEM_FIELDS) {
    const sent = form.get(name);
    if (sent === null || sent === undefined) continue;
    // forms send line breaks as CR LF
    const text = String(sent).replace(/\r\n/g, '\n').trim();
    if (text === '') {
      values.push([name, null]);
      continue;
    }
    if (DATE_FIELDS.includes(name)) {
      let real = false;
      try { real = isRealDay(text); } catch { /* not a date */ }
      if (!real) return { error: `${LABELS[name]} must be a date` };
    }
    const max = MAX_LENGTH[name];
    if (max && text.length > max) return { error: `${LABELS[name]} is too long (${max} characters at most)` };
    values.push([name, text]);
  }
  return { values };
}
