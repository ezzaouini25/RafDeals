// The one place that turns dates and numbers into text for the public site.
//
// The text must be the same on the server and in every browser, or React reports a
// hydration error (#418) for the visitors whose language or time zone differs from the
// server's. So every formatter here names its own locale and its own time zone. Nothing
// reads the default of the machine it runs on. A test (scripts/tests/format-locale.test.mjs)
// fails when this file, or a public page, does.

export const FORMAT_LOCALE = 'en-US';
export const FORMAT_TIME_ZONE = 'UTC';

const dateFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(FORMAT_LOCALE, { ...options, timeZone: FORMAT_TIME_ZONE });

const LONG_DATE = dateFormat({ year: 'numeric', month: 'long', day: 'numeric' });
const MONTH_YEAR = dateFormat({ year: 'numeric', month: 'short' });

// A stored time with no zone of its own is UTC, the zone of the database server.
// A value that is only a day ("2026-12-01") is that day at 00:00 UTC.
export function toDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null;
  let date: Date;
  if (value instanceof Date) {
    date = value;
  } else {
    let text = String(value).trim().replace(' ', 'T');
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) text += 'T00:00:00';
    date = new Date(/^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(text) ? `${text}Z` : text);
  }
  return Number.isNaN(date.getTime()) ? null : date;
}

// "December 1, 2026"
export function formatDate(value: unknown): string {
  const date = toDate(value);
  return date ? LONG_DATE.format(date) : 'N/A';
}

// "Dec 2026"
export function formatMonthYear(value: unknown): string | null {
  const date = toDate(value);
  return date ? MONTH_YEAR.format(date) : null;
}

// Today as "YYYY-MM-DD" in UTC, the same answer in every time zone
export function todayUtc(now: number = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

// The year for the footer, in UTC
export function currentYear(now: number = Date.now()): number {
  return new Date(now).getUTCFullYear();
}

const WHOLE = new Intl.NumberFormat(FORMAT_LOCALE);

// 12345 → "12,345"
export function formatNumber(num: number): string {
  return WHOLE.format(num);
}

// A number with at most two decimals, or the same as a currency ("$12.50"). `whole` drops
// the cents of a round amount.
export function formatDecimal(value: number, whole: boolean): string {
  return new Intl.NumberFormat(FORMAT_LOCALE, {
    maximumFractionDigits: 2,
    minimumFractionDigits: whole ? 0 : 2,
  }).format(value);
}

export function formatCurrency(value: number, currency: string, whole: boolean): string {
  return new Intl.NumberFormat(FORMAT_LOCALE, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

// 1000 → "1K", 1,500,000 → "1.5M"
export function formatNumberAbbreviated(num: number): string {
  if (num === 0) return '0';

  const absNum = Math.abs(num);
  const sign = num < 0 ? '-' : '';

  if (absNum >= 1_000_000) {
    const value = absNum / 1_000_000;
    return sign + (value % 1 === 0 ? value.toString() : value.toFixed(1)) + 'M';
  }
  if (absNum >= 1_000) {
    const value = absNum / 1_000;
    return sign + (value % 1 === 0 ? value.toString() : value.toFixed(1)) + 'K';
  }
  return sign + absNum.toString();
}
