// Ads: data comes with the page, impressions are sent in one batch, and the public
// advertisements endpoint runs a single query.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './load-ts.mjs';

const BROWSER = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/140.0 Safari/537.36';
const plain = (value) => JSON.parse(JSON.stringify(value));

function fakeDb(rows = []) {
  const db = {
    statements: [],
    down: false,
    execute: async (sql, params = []) => {
      db.statements.push({ sql: sql.replace(/\s+/g, ' ').trim(), params: [...params] });
      if (db.down) throw new Error('connect ECONNREFUSED');
      return [/^\s*SELECT/i.test(sql) ? rows : { affectedRows: 1 }];
    },
  };
  return db;
}
const dbModule = (db) => ({ __esModule: true, default: db });

const post = (body, userAgent = BROWSER) => new Request('https://rafdeals.test/api', {
  method: 'POST', headers: { 'user-agent': userAgent }, body: JSON.stringify(body),
});

const impressions = (db) => loadTs('app/api/public/sponsor/impression/route.ts', { '@/lib/db': dbModule(db) });

test('impressions: a batch is stored as one increment per shown slot', async () => {
  const db = fakeDb();
  const response = await impressions(db).POST(post({ sponsorIds: [3, 4, 3] }));
  assert.equal(response.status, 200);
  assert.deepEqual(db.statements.map((s) => s.sql), [
    'UPDATE sponsors SET impressions = impressions + ? WHERE id IN (?)',
    'UPDATE sponsors SET impressions = impressions + ? WHERE id IN (?)',
  ]);
  assert.deepEqual(db.statements.map((s) => s.params).sort(), [[1, 4], [2, 3]]);
});

test('impressions: different sponsors shown once need one query', async () => {
  const db = fakeDb();
  await impressions(db).POST(post({ sponsorIds: [3, 4, 5] }));
  assert.deepEqual(db.statements.map((s) => s.params), [[1, 3, 4, 5]]);
});

test('impressions: the old single form still works', async () => {
  const db = fakeDb();
  const response = await impressions(db).POST(post({ sponsorId: 9, placement: 'home' }));
  assert.equal(response.status, 200);
  assert.deepEqual(db.statements.map((s) => s.params), [[1, 9]]);
});

test('impressions: bots are ignored and bad input is rejected', async () => {
  const db = fakeDb();
  const { POST } = impressions(db);
  assert.equal((await POST(post({ sponsorIds: [1] }, 'Googlebot/2.1'))).status, 204);
  for (const body of [{}, { sponsorIds: [] }, { sponsorIds: ['1'] }, { sponsorIds: [0] },
    { sponsorIds: Array(21).fill(1) }, null]) {
    assert.equal((await POST(post(body))).status, 400, JSON.stringify(body));
  }
  assert.equal(db.statements.length, 0);
});

test('advertisements endpoint: one query and a CDN cache header', async () => {
  const db = fakeDb([{ id: 1, name: 'a', ad_data: '<b/>', size: '320x50', is_active: 1 }]);
  const { GET } = loadTs('app/api/public/advertisements/route.ts', { '@/lib/db': dbModule(db) });
  const url = new URL('https://rafdeals.test/api/public/advertisements?size=320x50');
  const log = console.log;
  console.log = () => {};
  const response = await GET({ nextUrl: url });
  console.log = log;
  assert.equal(response.status, 200);
  assert.equal(db.statements.length, 1);
  assert.deepEqual(db.statements[0].params, ['320x50']);
  assert.equal(response.headers.get('cache-control'), 'public, s-maxage=300, stale-while-revalidate=600');
  assert.equal((await response.json()).ad.id, 1);
});

test('queue: impressions of all slots leave in one beacon', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [];
  const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { sendBeacon: (url, body) => sent.push([url, JSON.parse(body)]) },
  });
  try {
    const { queueImpression } = loadTs('lib/impression-queue.ts');
    queueImpression(1);
    queueImpression(2);
    queueImpression(1);
    assert.equal(sent.length, 0);
    t.mock.timers.tick(1000);
    assert.deepEqual(sent, [['/api/public/sponsor/impression', { sponsorIds: [1, 2, 1] }]]);
  } finally {
    Object.defineProperty(globalThis, 'navigator', before);
  }
});

test('server loaders: only the sizes of the slot, and old data survives a failure', async () => {
  const db = fakeDb([
    { id: 1, size: '970x90' }, { id: 2, size: '320x100' }, { id: 3, size: '350x600' },
  ]);
  let entry;
  const unstable_cache = (callback) => async () => {
    try {
      entry = await callback();
    } catch (error) {
      if (!entry) throw error;
    }
    return entry;
  };
  const ads = loadTs('lib/ads.ts', {
    'server-only': {}, react: { cache: (fn) => fn }, 'next/cache': { unstable_cache }, './db': dbModule(db),
  });
  const ids = async () => plain((await ads.getSponsors('blog')).map((s) => s.id));
  assert.deepEqual(await ids(), [1, 2]);
  db.down = true;
  assert.deepEqual(await ids(), [1, 2]);
  assert.deepEqual(plain(await ads.getSponsors('contact')), []);
});
