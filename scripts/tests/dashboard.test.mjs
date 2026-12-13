// Run: node --test scripts/tests/dashboard.test.mjs
//
// The numbers on the admin dashboard, against a fake database.

import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './load-ts.mjs';

const TODAY = '2026-12-10';

const published = {
  offers: [{ id: 1, title: 'Seen and clicked' }, { id: 2, title: 'Never seen' }],
  deals: [{ id: 1, title: 'A deal' }],
  articles: [{ id: 1, title: 'A post' }],
};

const itemRow = (type, content_id, views, clicks) => ({
  type, content_id, v1: 0, c1: 0, v7: views, c7: clicks, v30: views, c30: clicks, va: views, ca: clicks,
});

function database({ analytics = true } = {}) {
  const asked = [];
  const execute = async (sql) => {
    asked.push(sql.replace(/\s+/g, ' ').trim());
    if (/AS today/.test(sql)) return [[{ today: TODAY }]];
    if (/FROM analytics/.test(sql)) {
      if (!analytics) throw Object.assign(new Error('missing'), { code: 'ER_NO_SUCH_TABLE' });
      if (/GROUP BY d, type/.test(sql)) {
        return [[
          { d: TODAY, type: 'offer', views: '40', clicks: '4' },
          { d: TODAY, type: 'article', views: '100', clicks: '0' },
          { d: '2026-12-01', type: 'deals', views: '10', clicks: '1' },
        ]];
      }
      return [[itemRow('offer', 1, '40', '4'), itemRow('deals', 1, '10', '1'), itemRow('article', 1, '100', '0'), itemRow('offer', 99, '500', '50')]];
    }
    if (/SELECT id, title, cover_image FROM (\w+)/.test(sql)) return [published[sql.match(/FROM (\w+)/)[1]]];
    if (/FROM offers WHERE is_active = 1/.test(sql)) return [[{ total: 2, recent: '1', earlier: '0' }]];
    if (/FROM deals WHERE is_active = 1/.test(sql)) return [[{ total: 1, recent: '1', earlier: '2' }]];
    if (/information_schema/.test(sql)) {
      return [[
        ...['offers', 'deals', 'articles'].flatMap((table_name) =>
          ['created_by', 'review_status', 'review_note'].map((column_name) => ({ table_name, column_name }))),
        { table_name: 'admin_audit_log', column_name: 'action' },
      ]];
    }
    if (/review_status = 'pending'/.test(sql)) return [[{ total: 2 }]];
    if (/COALESCE\(is_approved, 0\) = 0/.test(sql)) return [[{ kind: 'testimonial', total: 3 }]];
    if (/is_read = 0/.test(sql)) return [[{ total: 5 }]];
    if (/FROM admin_audit_log/.test(sql)) return [[{ id: 1, action: 'approved' }]];
    return [[]];
  };
  return { execute, asked };
}

// lib/schema.ts remembers its answer, so each test loads its own copy
const load = () => loadTs('lib/dashboard-data.ts');

test('no percentage is invented when there is nothing earlier to compare with', async () => {
  const numbers = await load().loadNumbers(database(), 7);
  assert.deepEqual(numbers.offers.change, { percent: null, isUp: true });
  assert.deepEqual(numbers.deals.change, { percent: -50, isUp: false });
});

test('every range has one entry per day, ending today', async () => {
  for (const days of [7, 30, 90]) {
    const numbers = await load().loadNumbers(database(), days);
    assert.equal(numbers.weeklyOffers.length, days);
    assert.equal(numbers.weeklyOffers.at(-1).date, TODAY);
    assert.equal(numbers.weeklySubscribers.length, days);
  }
  const numbers = await load().loadNumbers(database(), 7);
  assert.equal(numbers.compareOffers.length, 60, 'comparisons do not depend on the chosen range');
});

test('views, clicks and click-through rate for 7 and 30 days', async () => {
  const { traffic } = await load().loadNumbers(database(), 7);
  assert.deepEqual(traffic.last7, { views: 140, clicks: 4, clickRate: 10 }); // article views are not in the rate
  assert.deepEqual(traffic.last30, { views: 150, clicks: 5, clickRate: 10 });
  assert.equal(traffic.days.length, 30);
});

test('top lists hold only published items that were seen; unseen items are listed apart', async () => {
  const numbers = await load().loadNumbers(database(), 7);
  const names = (list) => list.map((item) => item.title);
  assert.deepEqual(names(numbers.traffic.topViews), ['A post', 'Seen and clicked', 'A deal']);
  assert.deepEqual(names(numbers.traffic.topClicks), ['Seen and clicked', 'A deal']);
  assert.deepEqual(names(numbers.topOffers.week), ['Seen and clicked']);
  assert.deepEqual(numbers.topOffers.today, []);
  assert.equal(numbers.traffic.quiet.total, 1);
  assert.deepEqual(names(numbers.traffic.quiet.items), ['Never seen']);
});

test('without the analytics table there are totals only', async () => {
  const numbers = await load().loadNumbers(database({ analytics: false }), 7);
  assert.equal(numbers.traffic, null);
  assert.deepEqual(numbers.weeklyOffers, []);
  assert.deepEqual(numbers.topOffers.allTime, []);
  assert.equal(numbers.offers.total, 2);
});

test('only approved reviews, comments and testimonials are counted in the totals', async () => {
  const db = database();
  await load().loadNumbers(db, 7);
  const members = db.asked.filter((sql) => sql.includes('FROM comments_testimonials'));
  assert.equal(members.length, 2);
  assert.ok(members.every((sql) => sql.includes('is_approved = 1')));
});

const viewer = (permissions, rolesActive = true) => ({ rolesActive, can: (name) => permissions.includes(name) });
const ALL = ['content.publish', 'moderation.manage', 'contacts.manage', 'activity.read'];

test('what is waiting, the messages and the latest actions', async () => {
  const found = await load().loadWaiting(database(), viewer(ALL));
  assert.deepEqual(found.waiting, { items: 6, reviews: 0, testimonials: 3, comments: 0, messages: 5 });
  assert.deepEqual(found.activity, { ready: true, rows: [{ id: 1, action: 'approved' }] });
});

test('parts an account may not see are not even read', async () => {
  const db = database();
  const found = await load().loadWaiting(db, viewer([]));
  assert.deepEqual(found, {
    waiting: { items: null, reviews: null, testimonials: null, comments: null, messages: null },
    contactMessages: [],
    activity: null,
  });
  assert.deepEqual(db.asked, []);
});

test('before the migration there is no queue count and the log says it is not ready', async () => {
  const found = await load().loadWaiting(database(), viewer(ALL, false));
  assert.equal(found.waiting.items, null);
  assert.deepEqual(found.activity, { ready: false, rows: [] });
});

test('contact messages are read without the sender address or device', async () => {
  const db = database();
  await load().loadWaiting(db, viewer(ALL));
  const messages = db.asked.find((sql) => sql.includes('ORDER BY id DESC LIMIT 4'));
  assert.ok(!messages.includes('*') && !/ip_address|fingerprint/.test(messages));
});
