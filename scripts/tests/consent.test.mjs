// Run: node --test scripts/tests/consent.test.mjs
//
// Nothing from Google or an advertiser loads, and no analytics cookie stays, until the
// visitor accepts. The browser and the database here are fakes.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const React = nodeRequire('react');
const { renderToStaticMarkup } = nodeRequire('react-dom/server');
globalThis.React = React;

const consent = loadTs('lib/consent.ts');
const GA = 'G-TEST';

function browser(cookie = '') {
  const element = (tag) => ({
    tag, attrs: {}, children: [],
    setAttribute(name, value) { this.attrs[name] = value; },
    appendChild(child) { this.children.push(child); },
  });
  const list = () => ({ children: [], appendChild(c) { this.children.push(c); }, prepend(...c) { this.children.unshift(...c); } });
  const jar = new Map(cookie.split('; ').filter(Boolean).map((pair) => pair.split('=')));
  const doc = {
    head: list(), body: list(),
    createElement: element,
    createTextNode: (text) => ({ text }),
    get cookie() { return [...jar].map((pair) => pair.join('=')).join('; '); },
    set cookie(value) { if (/Max-Age=0/.test(value)) jar.delete(value.split('=')[0]); },
  };
  const win = { reloads: 0, location: { hostname: 'rafdeals.com', reload: () => { win.reloads++; } } };
  return { win, doc };
}

const held = [{ id: 1, placement: 'head_close', nodes: [{ tag: 'script', attrs: { src: 'https://pagead2.googlesyndication.com/a.js' }, children: [] }] }];
const scriptsIn = (doc) => [...doc.head.children, ...doc.body.children].filter((node) => node.tag === 'script');

for (const [name, choice] of [['no choice yet', null], ['declined', 'rejected']]) {
  test(`${name}: no script is added and old analytics cookies are removed`, () => {
    const { win, doc } = browser('_ga=1; _ga_ABC=2; __gads=3; popup_closed=true');
    consent.applyConsent(choice, win, doc, GA, held);
    assert.equal(scriptsIn(doc).length, 0);
    assert.equal(win.dataLayer, undefined);
    assert.equal(doc.cookie, 'popup_closed=true');
    assert.equal(win.reloads, 0);
  });
}

test('after "Accept" Google Analytics loads with consent mode, then the held scripts, once', () => {
  const { win, doc } = browser();
  consent.applyConsent('accepted', win, doc, GA, held);
  consent.applyConsent('accepted', win, doc, GA, held);
  const sources = scriptsIn(doc).map((node) => node.src ?? node.attrs.src);
  assert.deepEqual(sources, [`https://www.googletagmanager.com/gtag/js?id=${GA}`, 'https://pagead2.googlesyndication.com/a.js']);
  const calls = win.dataLayer.map((args) => [...args]);
  assert.deepEqual(calls[0].slice(0, 2), ['consent', 'default']);
  assert.deepEqual(new Set(Object.values(calls[0][2])), new Set(['denied']));
  assert.deepEqual(calls[1].slice(0, 2), ['consent', 'update']);
  assert.deepEqual(new Set(Object.values(calls[1][2])), new Set(['granted']));
  assert.deepEqual(Object.keys(calls[1][2]).sort(), ['ad_personalization', 'ad_storage', 'ad_user_data', 'analytics_storage']);
});

test('withdrawing after "Accept" tells Google, removes cookies and reloads the page', () => {
  const { win, doc } = browser('_ga=1');
  consent.applyConsent('accepted', win, doc, GA, []);
  consent.applyConsent('rejected', win, doc, GA, []);
  assert.deepEqual(Object.values([...win.dataLayer.at(-1)][2])[0], 'denied');
  assert.equal(doc.cookie, '');
  assert.equal(win.reloads, 1);
});

test('the stored choice lasts six months, holds no visitor data, and old values are asked again', () => {
  const saved = new Map();
  const storage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) };
  consent.writeConsent(storage, 'rejected', 1000);
  assert.deepEqual(Object.keys(JSON.parse(saved.get(consent.CONSENT_KEY))).sort(), ['at', 'choice']);
  assert.equal(consent.readConsent(storage, 1000 + consent.CONSENT_LIFETIME_MS - 1), 'rejected');
  assert.equal(consent.readConsent(storage, 1000 + consent.CONSENT_LIFETIME_MS), null);
  saved.set(consent.CONSENT_KEY, 'accepted');
  assert.equal(consent.readConsent(storage), null);
  assert.equal(consent.readConsent({ getItem: () => { throw new Error('blocked'); } }), null);
});

const SNIPPET = [
  '<meta name="google-adsense-account" content="ca-pub-0">',
  '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script>',
  '<script>window.pixel = 1;</script>',
  '<noscript><img src="https://tracker.invalid/p.gif"></noscript>',
  '<script type="application/ld+json">{"@type":"Thing"}</script>',
  '<link rel="preload" href="https://tracker.invalid/x.js" as="script">',
].join('\n');

test('the page HTML holds no admin script that runs; verification tags stay', async () => {
  const scripts = [{ id: 7, placement: 'head_close', raw_code: SNIPPET }];
  const HeaderScripts = loadTs('components/HeaderScripts.tsx', {
    '@/lib/site-shell': { getSiteShell: async () => ({ headerScripts: scripts }) },
  }).default;
  const html = renderToStaticMarkup(await HeaderScripts({ placement: 'head_close' }));
  assert.match(html, /name="google-adsense-account"/);
  assert.match(html, /application\/ld\+json/);
  assert.doesNotMatch(html, /adsbygoogle|window\.pixel|tracker\.invalid|noscript/);

  const [waiting] = loadTs('lib/consent-scripts.ts').heldScripts(scripts);
  assert.equal(waiting.placement, 'head_close');
  assert.deepEqual(waiting.nodes.map((n) => n.tag), ['script', 'script', 'link']);
  assert.equal(waiting.nodes[1].children[0], 'window.pixel = 1;');
});

test('site verification tags reach the head without consent, typed as code or as fields', async () => {
  const names = ['google-site-verification', 'msvalidate.01', 'yandex-verification', 'p:domain_verify'];
  const scripts = [
    { id: 1, placement: 'head_open', raw_code: names.map((n) => `<meta name="${n}" content="typed-${n}">`).join('\n') + '<script>track()</script>' },
    ...names.map((name, i) => ({ id: i + 2, placement: 'head_open', payload: JSON.stringify({ type: 'meta', name, content: `field-${name}` }) })),
  ];
  const HeaderScripts = loadTs('components/HeaderScripts.tsx', {
    '@/lib/site-shell': { getSiteShell: async () => ({ headerScripts: scripts }) },
  }).default;
  const html = renderToStaticMarkup(await HeaderScripts({ placement: 'head_open' }));
  for (const name of names) {
    for (const content of [`typed-${name}`, `field-${name}`]) assert.ok(html.includes(`name="${name}" content="${content}"`), content);
  }
  assert.doesNotMatch(html, /track\(\)/);
});

test('a "$" typed into a payout amount is written once', () => {
  const { bareAmount } = loadTs('lib/payout.ts');
  assert.deepEqual(['$25', '$$25', '+$25', ' $ 25', '25', '600.00'].map(bareAmount), ['25', '25', '25', '25', '25', '600.00']);
});

test('the loader writes nothing into the page, and the layout loads Google only through it', () => {
  const Loader = loadTs('components/ConsentLoader.tsx').default;
  assert.equal(renderToStaticMarkup(React.createElement(Loader, { gaId: GA, scripts: held })), '');
  const layout = fs.readFileSync(path.join(root, 'app', 'layout.tsx'), 'utf8');
  assert.match(layout, /<ConsentLoader /);
  assert.doesNotMatch(layout, /GoogleAnalytics|googletagmanager/);
});

test('the footer has a "Cookie settings" button that reopens the banner', () => {
  const Footer = loadTs('components/layout/Footer.tsx', {
    '@/components/ui/SiteImage': { __esModule: true, default: () => null },
    '@/components/ui/NewsletterSubscribe': { __esModule: true, default: () => null },
  }).default;
  const find = (node) => {
    if (Array.isArray(node)) return node.map(find).find(Boolean);
    if (!node?.props) return null;
    if (node.type === 'button' && node.props.children === 'Cookie settings') return node;
    return find(node.props.children);
  };
  const button = find(Footer({}));
  assert.ok(button, 'no "Cookie settings" button');

  const sent = [];
  globalThis.window = { dispatchEvent: (event) => sent.push(event.type) };
  try { button.props.onClick(); } finally { delete globalThis.window; }
  assert.deepEqual(sent, [consent.OPEN_COOKIE_SETTINGS]);

  const banner = fs.readFileSync(path.join(root, 'components', 'ui', 'CookieConsent.tsx'), 'utf8');
  assert.match(banner, /addEventListener\(OPEN_COOKIE_SETTINGS/);
});

test('the consent record in the database has no address and no browser name', async () => {
  const inserts = [];
  const { saveCookieConsent } = loadTs('app/actions/cookie.ts', {
    '@/lib/db': { __esModule: true, default: { execute: async (sql, params) => { inserts.push(params); return [{}]; } } },
  });
  assert.equal(saveCookieConsent.length, 1);
  await saveCookieConsent('accepted');
  await saveCookieConsent('something else');
  assert.equal(inserts.length, 1);
  assert.deepEqual(inserts[0].slice(1), ['accepted', '', '']);
});

test('ad markup that tracks waits for consent; a plain banner does not', () => {
  for (const html of [
    '<ins class="adsbygoogle"></ins><script>1</script>',
    '<iframe src="https://partner.invalid/a"></iframe>',
    '<a href="https://p.invalid"><img src="/uploads/b.webp"></a><img src="https://p.invalid/i" width="1" height="1">',
    '<img src="x" onerror="go()">',
    '<img src="https://ad.doubleclick.net/p">',
  ]) assert.equal(consent.adNeedsConsent(html), true, html);
  assert.equal(consent.adNeedsConsent('<a href="https://partner.invalid"><img src="https://partner.invalid/b.png" width="970" height="90" alt="on sale"></a>'), false);
});
