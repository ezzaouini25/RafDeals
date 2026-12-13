// The optional "terms we checked" fields (docs/migrations/2026-12-offer-deal-fields.sql).
// A small in-memory database, with or without the new columns, behind the real queries,
// admin routes and item pages. No real database, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';
import { fakeGuard } from './fake-guard.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const React = nodeRequire('react');
const { renderToStaticMarkup } = nodeRequire('react-dom/server');
const { NextRequest } = nodeRequire('next/server');
globalThis.React = React;

const NEW = ['expires_at', 'requirements', 'cost_note', 'last_checked_at', 'checked_by'];
const PUBLISHED = 'March 15, 2025';

function item(id, slug, extra = {}) {
  return {
    id, slug, title: `Item ${slug}`, content: '<p>Text</p>', offer_link: `https://merchant.example.invalid/${slug}`,
    brand_name: 'Merchant', payout_amount: '$10', pay_name: 'Bonus', country: '', rating: null, is_active: 1, is_boosted: 0,
    views: 0, clicks: 0, verified_date: null, cover_image: null, withdraw_method: null, author_id: null, category_id: null,
    created_at: '2025-03-15 10:00:00', updated_at: '2025-03-15 10:00:00', ...extra,
  };
}

function database({ columns, offers = [], deals = [] }) {
  const empty = columns ? Object.fromEntries(NEW.map((name) => [name, null])) : {};
  const tables = { offers: offers.map((r) => ({ ...empty, ...r })), deals: deals.map((r) => ({ ...empty, ...r })) };
  const statements = [];
  const today = new Date().toISOString().slice(0, 10);

  async function execute(sql, params = []) {
    const s = sql.replace(/\s+/g, ' ').trim();
    statements.push({ sql: s, params: [...params] });
    if (/information_schema/i.test(s)) {
      return [columns ? ['offers', 'deals'].flatMap((table_name) => NEW.map((column_name) => ({ table_name, column_name }))) : []];
    }
    if (!columns && NEW.some((name) => s.includes(name))) throw new Error(`Unknown column in: ${s}`);

    const insert = s.match(/^INSERT INTO (offers|deals) \(([^)]*)\) VALUES \(([^)]*)\)/);
    if (insert) {
      const names = insert[2].split(',').map((n) => n.trim());
      assert.equal(names.length, params.length);
      assert.equal(insert[3].split(',').length, params.length);
      tables[insert[1]].push({ ...empty, id: 100, ...Object.fromEntries(names.map((n, i) => [n, params[i]])) });
      return [{ insertId: 100 }];
    }
    const update = s.match(/^UPDATE (offers|deals) SET (.*) WHERE id = \?$/);
    if (update) {
      const row = tables[update[1]].find((r) => r.id === Number(params.at(-1)));
      update[2].split(', ').forEach((part, i) => { row[part.split(' = ')[0]] = params[i]; });
      return [{ affectedRows: 1 }];
    }
    const from = s.match(/^SELECT .*? FROM (offers|deals)\b/);
    if (!from) return [[]];
    let rows = tables[from[1]];
    if (/slug = \? AND id/.test(s) || /^SELECT id FROM \w+ WHERE slug = \?$/.test(s)) rows = rows.filter((r) => r.slug === params[0] && /^SELECT id FROM/.test(s) && !/AND id/.test(s));
    else if (/\b[od]\.slug = \?/.test(s)) rows = rows.filter((r) => r.slug === params[0]);
    if (/\b[od]\.id <> \?/.test(s)) rows = rows.filter((r) => r.id !== Number(params[0]));
    if (/WHERE id = \?$/.test(s)) rows = rows.filter((r) => r.id === Number(params[0]));
    if (/expires_at >= CURDATE\(\)/.test(s)) rows = rows.filter((r) => !r.expires_at || r.expires_at >= today);
    if (/^SELECT COUNT\(\*\)/.test(s)) return [[{ total: rows.length }]];
    return [rows.map((r) => ({ ...r }))];
  }

  const pool = { execute, query: execute };
  return { pool, tables, statements, writes: () => statements.filter((q) => /^(INSERT|UPDATE)/.test(q.sql)) };
}

const nothing = () => null;
const icons = new Proxy({}, { get: () => nothing });
const Link = ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children);

function fakes(db) {
  const db_ = { __esModule: true, default: db.pool };
  return {
    react: { ...React, cache: (fn) => fn },
    './db': db_,
    '@/lib/db': db_,
    'next/link': { __esModule: true, default: Link },
    'next/image': { __esModule: true, default: ({ src, alt }) => React.createElement('img', { src, alt }) },
    'next/navigation': { notFound: () => { throw new Error('404'); }, useRouter: () => ({}), usePathname: () => '/x' },
    'next/cache': { revalidatePath() {}, revalidateTag() {}, unstable_cache: (fn) => fn },
    'lucide-react': icons,
    '@/components/ui/ServerAds': { SponsorAd: nothing, DisplayAd: nothing },
    '@/components/ui/FromCategoryNav': { BackLink: nothing, CategoryCrumb: nothing },
    '@/components/ui/Flag': { __esModule: true, default: nothing },
    '@/app/actions/review': {},
    '@/lib/use-browser': { useDeviceFingerprint: () => '' },
    '@/lib/admin-guard': fakeGuard('editor'), // before the roles migration an editor publishes
    '@vercel/blob': { put: async () => ({}), del: async () => {} },
  };
}

const queriesFor = (db) => loadTs('lib/queries.ts', fakes(db));
const route = (db, name) => loadTs(`app/api/admin/${name}/route.ts`, fakes(db));
const send = (handler, method, fields, query = '') => {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, value);
  return handler(new NextRequest(`http://localhost/api/admin/x${query}`, method === 'GET' ? {} : { method, body }));
};
async function page(db, section, slug) {
  const Page = loadTs(`app/${section}/[slug]/page.tsx`, fakes(db)).default;
  return renderToStaticMarkup(await Page({ params: Promise.resolve({ slug }) }));
}

const FORM = { title: 'T', slug: 'new-one', content: '<p>x</p>', offer_link: 'https://example.invalid' };
const TERMS = { expires_at: '2999-12-31', requirements: "New customers only; O'Brien -- test\nSecond line", cost_note: '$12 a month', last_checked_at: '2026-12-01', checked_by: 'Sam' };
const verifiedRow = (date) => new RegExp(`>Verified</span><span[^>]*>${date}<`);

for (const section of ['offers', 'deals']) {
  test(`${section}, columns missing: the app asks once and then behaves as before`, async () => {
    const db = database({ columns: false, [section]: [item(1, 'a')] });
    const queries = queriesFor(db);
    const name = section === 'offers' ? 'Offer' : 'Deal';
    await queries[`getAll${name}s`]();
    await queries[`getSitemap${name}s`]();
    await queries[`getRelated${name}s`](1);
    // the app asks once about the term columns and once about the reward columns, and nothing more
    assert.equal(db.statements.filter((q) => /information_schema/.test(q.sql) && q.params.includes('expires_at')).length, 1);
    assert.equal(db.statements.filter((q) => /information_schema/.test(q.sql) && q.params.includes('reward_type')).length, 1);
    assert.equal(db.statements.filter((q) => /information_schema/.test(q.sql)).length, 2);

    const create = await send(route(db, section).POST, 'POST', { ...FORM, ...TERMS });
    assert.equal(create.status, 200);
    const edit = await send(route(db, `${section}/edit`).PUT, 'PUT', { id: '1', title: 'Changed', ...TERMS });
    assert.equal(edit.status, 200);
    for (const write of db.writes()) for (const column of NEW) assert.ok(!write.sql.includes(column), write.sql);
    for (const row of db.tables[section]) for (const column of NEW) assert.ok(!(column in row), column);

    const list = await (await send(route(db, section).GET, 'GET', {})).json();
    assert.ok(!('itemFields' in list));

    const html = await page(db, section, 'a');
    assert.doesNotMatch(html, /Terms we checked|has ended|Last checked/);
    // the publish date is never shown as a verification date; with no check date there is no badge
    assert.doesNotMatch(html, />Verified<\/span>/);
    assert.doesNotMatch(html, new RegExp(`Verified (<!-- -->)?${PUBLISHED}`));
    assert.doesNotMatch(html, new RegExp(`Verified ${name}`));
  });

  test(`${section}, columns missing: an entered verification date is still shown`, async () => {
    const db = database({ columns: false, [section]: [item(1, 'a', { verified_date: '2026-09-15' })] });
    assert.match(await page(db, section, 'a'), verifiedRow('September (14|15), 2026'));
  });

  test(`${section}, columns present: the admin saves the five fields as parameters`, async () => {
    const db = database({ columns: true, [section]: [item(1, 'a')] });
    const list = await (await send(route(db, section).GET, 'GET', {})).json();
    assert.equal(list.itemFields, true);

    assert.equal((await send(route(db, section).POST, 'POST', { ...FORM, ...TERMS })).status, 200);
    const created = db.tables[section].find((r) => r.id === 100);
    for (const column of NEW) assert.equal(created[column], TERMS[column], column);
    assert.ok(!db.writes()[0].sql.includes('Brien'), 'values must not be written into the SQL');

    const edit = route(db, `${section}/edit`).PUT;
    assert.equal((await send(edit, 'PUT', { id: '1', ...TERMS, cost_note: '', expires_at: '' })).status, 200);
    const row = db.tables[section][0];
    assert.equal(row.checked_by, 'Sam');
    assert.equal(row.cost_note, null);
    assert.equal(row.expires_at, null);

    const before = db.writes().length;
    for (const bad of [{ expires_at: '2026-02-31' }, { last_checked_at: 'yesterday' }, { checked_by: 'x'.repeat(101) }]) {
      assert.equal((await send(edit, 'PUT', { id: '1', ...bad })).status, 400, JSON.stringify(bad).slice(0, 40));
      assert.equal((await send(route(db, section).POST, 'POST', { ...FORM, slug: 'other', ...bad })).status, 400);
    }
    assert.equal(db.writes().length, before);
  });

  test(`${section}, columns present: the page shows the terms we checked`, async () => {
    const db = database({ columns: true, [section]: [item(1, 'a', { ...TERMS, verified_date: '2026-09-30' })] });
    const html = await page(db, section, 'a');
    assert.match(html, /Terms we checked/);
    assert.match(html, /New customers only/);
    assert.match(html, /\$12 a month/);
    assert.match(html, /December 31, 2999/);
    assert.match(html, /Last checked: December 1, 2026(<!-- -->)? by Sam/);
    assert.match(html, verifiedRow('December 1, 2026'));
    // the header shows the same day, not the older entered verification date
    assert.match(html, /Verified (<!-- -->)?December 1, 2026/);
    assert.doesNotMatch(html, /September (29|30), 2026/);
  });

  test(`${section}: an ended one leaves lists and the sitemap, and its page still opens`, async () => {
    const rows = [item(1, 'ended', { expires_at: '2020-01-01' }), item(2, 'later', { expires_at: '2999-01-01' }), item(3, 'open')];
    const db = database({ columns: true, [section]: rows });
    const queries = queriesFor(db);
    const name = section === 'offers' ? 'Offer' : 'Deal';
    const lists = {
      all: await queries[`getAll${name}s`](),
      featured: await queries[`getFeatured${name}s`](6),
      category: await queries[`get${name}sByCategorySlug`]('c'),
      related: await queries[`getRelated${name}s`](3),
      sitemap: await queries[`getSitemap${name}s`](),
      search: (await queries.searchContent('item'))[section],
    };
    if (section === 'offers') {
      const api = loadTs('app/api/public/offers/route.ts', fakes(db)).GET;
      lists.api = (await (await api({ nextUrl: new URL('http://localhost/api/public/offers') })).json()).offers;
    }
    for (const [label, list] of Object.entries(lists)) {
      const slugs = list.map((r) => r.slug);
      assert.ok(!slugs.includes('ended'), `${label}: ${slugs}`);
      assert.ok(slugs.includes('later'), `${label}: ${slugs}`);
    }

    const html = await page(db, section, 'ended');
    assert.match(html, section === 'offers' ? /This offer has ended/ : /This deal has ended/);
    assert.doesNotMatch(html, section === 'offers' ? /This deal has ended/ : /This offer has ended/);
    assert.match(html, new RegExp(`href="/${section}/later"`));
    assert.doesNotMatch(html, /merchant\.example\.invalid/);
    // the badge says the item ended and claims no check
    assert.match(html, />Ended<\/span>|Ended<\/span>/);
    assert.doesNotMatch(html, /Verified (Offer|Deal)|>Verified<\/span>/);
    assert.match(await page(db, section, 'open'), /merchant\.example\.invalid\/open/);
  });

  test(`${section}: "Verified" and "Last checked" never use the publish date once the columns exist`, async () => {
    const db = database({ columns: true, [section]: [item(1, 'a', { requirements: 'Something' })] });
    const html = await page(db, section, 'a');
    assert.match(html, /Terms we checked/);
    assert.doesNotMatch(html, /Last checked/);
    assert.doesNotMatch(html, />Verified<\/span>/);
  });
}
