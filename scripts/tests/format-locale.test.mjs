// Run: node --test scripts/tests/format-locale.test.mjs
//
// The public site must write dates and numbers the same way on the server and in every
// browser, or React reports a hydration error (#418) for visitors whose language or time
// zone differs. lib/format.ts is the one place that formats, with a fixed locale and a fixed
// time zone. These tests fail when it, or a public page, reads the default of the machine.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { loadTs, root } from './load-ts.mjs';

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

// ---------- what the scanner looks for ----------

// A formatter that names no locale or no time zone uses the machine's own
export function defaultLocaleUses(source) {
  const found = [];
  if (/\.toLocale(Date|Time)?String\(/.test(source)) found.push('toLocale…String');
  for (const match of source.matchAll(/new Intl\.(DateTimeFormat|NumberFormat|RelativeTimeFormat|ListFormat|PluralRules|Collator)\(([^)]*)/g)) {
    if (!/^\s*FORMAT_LOCALE\b/.test(match[2])) found.push(`Intl.${match[1]} without FORMAT_LOCALE`);
  }
  if (/\bIntl\.(DateTimeFormat|NumberFormat)\(\)/.test(source)) found.push('Intl without arguments');
  if (/\.(getFullYear|getMonth|getDate|getDay|getHours|getMinutes|getTimezoneOffset)\(/.test(source)) found.push('local date part');
  return found;
}

test('the scanner itself notices a default locale or time zone', () => {
  assert.ok(defaultLocaleUses('x.toLocaleDateString()').length);
  assert.ok(defaultLocaleUses("new Date().toLocaleString('en-US')").length);
  assert.ok(defaultLocaleUses('new Intl.NumberFormat(undefined, {})').length);
  assert.ok(defaultLocaleUses("new Intl.DateTimeFormat('de-DE', {})").length);
  assert.ok(defaultLocaleUses('new Date().getFullYear()').length);
  assert.deepEqual(defaultLocaleUses('new Intl.NumberFormat(FORMAT_LOCALE, {})'), []);
});

// ---------- lib/format.ts ----------

test('lib/format.ts names its locale and time zone everywhere', () => {
  const source = read('lib/format.ts');
  assert.match(source, /FORMAT_LOCALE = 'en-US'/);
  assert.match(source, /FORMAT_TIME_ZONE = 'UTC'/);
  assert.deepEqual(defaultLocaleUses(source), []);
  // the one place a date formatter is made adds the time zone to every format
  assert.equal(source.match(/new Intl\.DateTimeFormat\(/g)?.length, 1);
  assert.match(source, /\{ \.\.\.options, timeZone: FORMAT_TIME_ZONE \}/);
});

test('no formatter of lib/format.ts reaches for the default locale or time zone', () => {
  // Every Intl formatter and every toLocale call is replaced by one that throws when it is
  // made without a locale, or a date one without a time zone.
  const realDate = Intl.DateTimeFormat;
  const realNumber = Intl.NumberFormat;
  const realToLocale = ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'].map((n) => [n, Date.prototype[n]]);
  const checked = (Real, needsZone) =>
    new Proxy(Real, {
      construct(target, args) {
        if (typeof args[0] !== 'string') throw new Error('formatter made without a locale');
        if (needsZone && !args[1]?.timeZone) throw new Error('date formatter made without a time zone');
        return Reflect.construct(target, args);
      },
      apply(target, self, args) {
        if (typeof args[0] !== 'string') throw new Error('formatter made without a locale');
        if (needsZone && !args[1]?.timeZone) throw new Error('date formatter made without a time zone');
        return Reflect.apply(target, self, args);
      },
    });
  Intl.DateTimeFormat = checked(realDate, true);
  Intl.NumberFormat = checked(realNumber, false);
  for (const [name] of realToLocale) Date.prototype[name] = () => { throw new Error(`${name} reads the default locale`); };
  try {
    const f = loadTs('lib/format.ts');
    const date = new Date('2026-12-01T23:30:00Z');
    assert.equal(f.formatDate(date), 'December 1, 2026');
    assert.equal(f.formatMonthYear('2026-12-01'), 'Dec 2026');
    assert.equal(f.formatNumber(1234567), '1,234,567');
    assert.equal(f.formatDecimal(12.5, false), '12.50');
    assert.equal(f.formatCurrency(300, 'USD', true), '$300');
    assert.equal(f.todayUtc(Date.parse('2026-12-31T23:30:00Z')), '2026-12-31');
    assert.equal(f.currentYear(Date.parse('2026-12-31T23:30:00Z')), 2026);
  } finally {
    Intl.DateTimeFormat = realDate;
    Intl.NumberFormat = realNumber;
    for (const [name, fn] of realToLocale) Date.prototype[name] = fn;
  }
});

test('the same text comes out in other languages and time zones', () => {
  // Windows ignores the language variables, so the child process takes the time zone from
  // TZ at run time and gets its default locale from a wrapper around Intl.
  const script = `
    process.env.TZ = process.env.TEST_TZ;
    for (const name of ['DateTimeFormat', 'NumberFormat']) {
      const Real = Intl[name];
      const withDefault = (args) => (args[0] === undefined ? [process.env.TEST_LOCALE, ...args.slice(1)] : args);
      Intl[name] = new Proxy(Real, {
        construct: (target, args) => Reflect.construct(target, withDefault(args)),
        apply: (target, self, args) => Reflect.apply(target, self, withDefault(args)),
      });
    }
    import { loadTs } from ${JSON.stringify(pathToFileURL(path.join(root, 'scripts/tests/load-ts.mjs')).href)};
    const f = loadTs('lib/format.ts');
    const d = loadTs('lib/offer-display.ts');
    const t = loadTs('lib/item-terms.ts');
    const late = new Date('2026-12-01T23:30:00Z');
    console.log(JSON.stringify([
      f.formatDate(late), f.formatDate('2026-12-01'), f.formatDate('2026-12-01 23:30:00'), f.formatMonthYear(late),
      f.formatNumber(1234567.891), f.formatNumberAbbreviated(1500000), f.todayUtc(Date.parse('2026-12-31T23:30:00Z')),
      f.currentYear(Date.parse('2026-12-31T23:30:00Z')), d.formatAmount(12.5, 'USD'), d.formatAmount(5000, 'POINTS'),
      d.formatAmount(20, 'PERCENT'), t.formatDay('2026-12-01'), t.cardCheck({ last_checked_at: '2026-12-01' }).month,
      t.hasEnded({ expires_at: '2026-12-01' }, '2026-12-02'),
    ]));`;
  const results = new Set();
  for (const env of [
    { TEST_TZ: 'UTC', TEST_LOCALE: 'en-US' },
    { TEST_TZ: 'America/Los_Angeles', TEST_LOCALE: 'ar-SA' },
    { TEST_TZ: 'Asia/Tokyo', TEST_LOCALE: 'ja-JP' },
    { TEST_TZ: 'Pacific/Kiritimati', TEST_LOCALE: 'de-DE' },
  ]) {
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
      env: { ...process.env, ...env }, encoding: 'utf8', cwd: root,
    });
    assert.equal(run.status, 0, run.stderr);
    results.add(run.stdout.trim());
  }
  assert.equal(results.size, 1, [...results].join('\n'));
  const [first] = [...results];
  assert.match(first, /December 1, 2026/);
  assert.match(first, /\$12\.50/);
});

// ---------- the public site ----------

const LIST_FILES = (dir) =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return LIST_FILES(rel);
    return /\.(ts|tsx)$/.test(entry.name) ? [rel] : [];
  });

// The admin screens run only in the browser after they have loaded their data, and the API
// routes never reach a browser, so they cannot cause a hydration difference.
const PUBLIC_FILES = ['app', 'components', 'lib']
  .flatMap(LIST_FILES)
  .filter((file) => !/^(app\/admin|app\/api|components\/admin)\//.test(file))
  .filter((file) => file !== 'lib/format.ts');

// Where a local date part is read on purpose, and why
const LOCAL_PARTS_ALLOWED = {
  'lib/item-terms.ts': 'dayOf reads the DATE column on the server, before it is turned into text',
  'lib/fingerprint.ts': 'the browser fingerprint is never shown',
};

test('no public file formats with the default locale or time zone', () => {
  const problems = [];
  for (const file of PUBLIC_FILES) {
    const uses = defaultLocaleUses(read(file)).filter((use) => !(use === 'local date part' && LOCAL_PARTS_ALLOWED[file]));
    if (uses.length) problems.push(`${file}: ${uses.join(', ')}`);
  }
  assert.deepEqual(problems, [], 'format through lib/format.ts');
});

test('the footer year and the "ended" answer come from the server', () => {
  assert.doesNotMatch(read('components/layout/Footer.tsx'), /new Date/);
  assert.match(read('app/layout.tsx'), /year=\{currentYear\(\)\}/);
  const { toOfferCard } = loadTs('lib/listing.ts');
  const row = { id: 1, title: 't', slug: 's', created_at: new Date(), last_checked_at: new Date(2026, 11, 1), expires_at: new Date(2020, 0, 5), verified_date: new Date(2026, 10, 3) };
  const card = toOfferCard(row);
  assert.equal(card.ended, true);
  assert.equal(card.expires_at, '2020-01-05');
  assert.equal(card.last_checked_at, '2026-12-01');
  assert.equal(card.verified_date, '2026-11-03');
  // a card without the new columns carries no end date and no answer
  assert.equal('ended' in toOfferCard({ id: 2, title: 't', slug: 's', created_at: new Date() }), false);
});
