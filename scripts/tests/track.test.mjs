// View and click counting: getters only read, one beacon endpoint counts views,
// and the click endpoints store the same two writes with fewer queries.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './load-ts.mjs';

const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36';

// Records every statement. UPDATE and SELECT find a row only for `knownId` / `known-slug`.
function fakeDb(knownId = 5) {
  const db = {
    statements: [],
    execute: async (sql, params = []) => {
      db.statements.push({ sql: sql.replace(/\s+/g, ' ').trim(), params: [...params] });
      const found = params.includes(knownId) || params.includes('known-slug');
      if (/^\s*SELECT/i.test(sql)) return [found ? [{ id: knownId, slug: 'known-slug', content: '' }] : []];
      return [{ affectedRows: found || /^\s*INSERT/i.test(sql) ? 1 : 0 }];
    },
    writes: () => db.statements.filter((s) => !s.sql.startsWith('SELECT')),
  };
  return db;
}

const dbModule = (db) => ({ __esModule: true, default: db });

function request(body, { userAgent = BROWSER, ip = '203.0.113.9' } = {}) {
  const headers = { 'x-forwarded-for': ip };
  if (userAgent !== null) headers['user-agent'] = userAgent;
  return new Request('https://rafdeals.test/api/public/track', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function loadBeacon(db) {
  return loadTs('app/api/public/track/route.ts', { '@/lib/db': dbModule(db) });
}

// ------------------------------------------------------------------ getters
test('offer, deal and article getters only read', async () => {
  const db = fakeDb();
  const queries = loadTs('lib/queries.ts', { react: { cache: (fn) => fn }, './db': dbModule(db) });
  for (const get of ['getOfferBySlug', 'getDealBySlug', 'getArticleBySlug']) {
    assert.ok(await queries[get]('known-slug'), get);
  }
  assert.deepEqual(db.writes(), []);
});

// ------------------------------------------------------------------ beacon
for (const [type, table] of [['offer', 'offers'], ['deal', 'deals'], ['article', 'articles']]) {
  test(`beacon: counts a ${type} view as before and returns 204`, async () => {
    const db = fakeDb();
    const response = await loadBeacon(db).POST(request({ type, id: 5 }));
    assert.equal(response.status, 204);
    assert.deepEqual(db.statements.map((s) => s.sql), [
      `UPDATE ${table} SET views = views + 1, updated_at = updated_at WHERE id = ? AND is_active = 1`,
      'INSERT INTO analytics (content_id, type, views, clicks, date) VALUES (?, ?, 1, 0, CURDATE()) ON DUPLICATE KEY UPDATE views = views + 1',
    ]);
    assert.deepEqual(db.statements[1].params, [5, type]);
  });
}

test('beacon: no daily row for an unknown or inactive item', async () => {
  const db = fakeDb();
  const response = await loadBeacon(db).POST(request({ type: 'offer', id: 999 }));
  assert.equal(response.status, 204);
  assert.equal(db.statements.length, 1);
});

test('beacon: bot user agents are ignored', async () => {
  const db = fakeDb();
  const { POST } = loadBeacon(db);
  for (const userAgent of [
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'Mozilla/5.0 (compatible; bingbot/2.0)',
    'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/140.0',
    'facebookexternalhit/1.1',
    'curl/8.4.0',
    '',
    null,
  ]) {
    const response = await POST(request({ type: 'offer', id: 5 }, { userAgent }));
    assert.equal(response.status, 204, String(userAgent));
  }
  assert.deepEqual(db.statements, []);
});

test('beacon: bad input is rejected without a query', async () => {
  const db = fakeDb();
  const { POST } = loadBeacon(db);
  const bad = [
    'not json', '', 'null', '[]', '5',
    {}, { type: 'offer' }, { id: 5 },
    { type: 'page', id: 5 }, { type: '__proto__', id: 5 }, { type: 'toString', id: 5 },
    { type: 'offer', id: '5' }, { type: 'offer', id: 0 }, { type: 'offer', id: -1 },
    { type: 'offer', id: 1.5 }, { type: 'offer', id: 1e300 },
    { type: 'offer', id: 5, extra: true },
    { type: 'offer', id: '5 OR 1=1' },
    JSON.stringify({ type: 'offer', id: 5, pad: 'x'.repeat(5000) }),
  ];
  for (const [index, body] of bad.entries()) {
    const response = await POST(request(body, { ip: `198.51.100.${index + 1}` }));
    assert.equal(response.status, 400, JSON.stringify(body).slice(0, 60));
  }
  assert.deepEqual(db.statements, []);
});

test('beacon: more than 30 requests a minute from one IP are refused', async (t) => {
  let now = 1_000_000;
  t.mock.method(Date, 'now', () => now);
  const db = fakeDb();
  const { POST } = loadBeacon(db);
  const send = (ip) => POST(request({ type: 'offer', id: 5 }, { ip }));
  for (let i = 0; i < 30; i += 1) assert.equal((await send('203.0.113.1')).status, 204);
  assert.equal((await send('203.0.113.1')).status, 429);
  assert.equal(db.statements.length, 60);
  assert.equal((await send('203.0.113.2')).status, 204, 'another IP is not affected');
  now += 60_000;
  assert.equal((await send('203.0.113.1')).status, 204, 'the window resets');
});

// ------------------------------------------------------------------ clicks
for (const [type, table] of [['offer', 'offers'], ['deal', 'deals']]) {
  const load = (db) => loadTs(`app/api/public/${table}/track-click/route.ts`, { '@/lib/db': dbModule(db) });
  const daily = `INSERT INTO analytics (content_id, type, views, clicks, date) VALUES (?, '${type}', 0, 1, CURDATE()) ON DUPLICATE KEY UPDATE clicks = clicks + 1`;

  test(`${type} click with an id: UPDATE by id plus the daily row`, async () => {
    const db = fakeDb();
    const response = await load(db).POST(request({ slug: 'known-slug', id: 5 }));
    assert.equal(response.status, 200);
    assert.deepEqual(db.statements.map((s) => s.sql), [
      `UPDATE ${table} SET clicks = clicks + 1, updated_at = updated_at WHERE id = ?`, daily,
    ]);
    assert.deepEqual(db.statements.map((s) => s.params), [[5], [5]]);
  });

  test(`${type} click from an older page (slug only) still counts`, async () => {
    const db = fakeDb();
    const response = await load(db).POST(request({ slug: 'known-slug' }));
    assert.equal(response.status, 200);
    assert.equal(db.writes().length, 2);
    assert.deepEqual(db.writes().map((s) => s.params), [[5], [5]]);
  });

  test(`${type} click on an unknown item: 404 and no daily row`, async () => {
    const db = fakeDb();
    const response = await load(db).POST(request({ slug: 'gone', id: 999 }));
    assert.equal(response.status, 404);
    assert.equal(db.writes().filter((s) => s.sql.startsWith('INSERT')).length, 0);
  });
}

// ------------------------------------------------------------------ click abuse limits
for (const [name, file, body] of [
  ['sponsor', 'app/api/public/sponsor/click/route.ts', { sponsorId: 5, placement: 'sidebar' }],
  ['offer', 'app/api/public/offers/track-click/route.ts', { slug: 'known-slug', id: 5 }],
  ['deal', 'app/api/public/deals/track-click/route.ts', { slug: 'known-slug', id: 5 }],
]) {
  const load = (db) => loadTs(file, { '@/lib/db': dbModule(db) });

  test(`${name} click: bot user agents are not counted`, async () => {
    const db = fakeDb();
    const { POST } = load(db);
    for (const userAgent of ['Mozilla/5.0 (compatible; Googlebot/2.1)', 'curl/8.4.0', '', null]) {
      assert.equal((await POST(request(body, { userAgent }))).status, 204, String(userAgent));
    }
    assert.deepEqual(db.statements, []);
  });

  test(`${name} click: more than 30 a minute from one address are refused`, async (t) => {
    let now = 1_000_000;
    t.mock.method(Date, 'now', () => now);
    const db = fakeDb();
    const { POST } = load(db);
    const send = (ip) => POST(request(body, { ip }));
    for (let i = 0; i < 30; i += 1) assert.equal((await send('203.0.113.1')).status, 200);
    const counted = db.statements.length;
    assert.equal((await send('203.0.113.1')).status, 429);
    assert.equal(db.statements.length, counted);
    assert.equal((await send('203.0.113.2')).status, 200, 'another address is not affected');
    now += 60_000;
    assert.equal((await send('203.0.113.1')).status, 200, 'the window resets');
  });
}
