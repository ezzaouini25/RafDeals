// Run: node --test scripts/tests/hydration.test.mjs
//
// React hydration message #418 on /search (a page made on request) came from the page
// metadata streaming in while React took over the page. These checks keep the two things that
// removed it, next to scripts/tests/format-locale.test.mjs, which keeps the formatting
// the same in every language and time zone.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { root } from './load-ts.mjs';

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('every browser gets the page metadata with the page, not streamed after it', () => {
  const match = read('next.config.ts').match(/^\s*htmlLimitedBots: (\/.*\/[a-z]*),/m);
  assert.ok(match, 'next.config.ts sets htmlLimitedBots');
  const pattern = new Function(`return ${match[1]}`)();
  for (const agent of [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile Safari/604.1',
    'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    '',
  ]) {
    assert.ok(pattern.test(agent), `matches "${agent.slice(0, 40)}"`);
  }
});

test('the search page reads its ad data with the results and passes it to the ad slots', () => {
  const page = read('app/search/page.tsx');
  assert.doesNotMatch(page, /ServerAds|<SponsorAd|<DisplayAd/);
  assert.match(page, /getSponsors\('home'\)/);
  assert.match(page, /<AdPlacement placement="home" sponsors=\{sponsors\}/);
  assert.match(page, /<GoogleAdSense placement="home" ads=\{homeAds\}/);
  assert.match(page, /<GoogleAdSense placement="in_content_top" ads=\{contentAds\}/);
});

// Reads that are safe, and why
const RENDER_READS_ALLOWED = {
  'components/ui/GoogleAdSense.tsx': 'getDevice runs only once useIsBrowser() says the browser has taken over',
};

test('nothing public reads the browser while it renders', () => {
  // window, document and navigator are for effects and handlers; a render that reads them
  // gives the server and the browser different text. Math.random and Date.now are the same.
  const bad = [];
  const walk = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).forEach((entry) => {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return walk(rel);
    if (!/\.tsx$/.test(entry.name) || /^(app\/admin|components\/admin)\//.test(rel) || RENDER_READS_ALLOWED[rel]) return;
    const lines = read(rel).split('\n');
    lines.forEach((line, i) => {
      if (/^\s*(\/\/|\*)/.test(line)) return;
      // a use that sits in the body of a component and not in a function or effect would start
      // at the component's own indentation: two spaces
      if (/^ {2}(const|let|var) [^=]*= .*\b(window|document|navigator)\./.test(line)) bad.push(`${rel}:${i + 1} ${line.trim()}`);
      if (/^ {2}(const|let|var) [^=]*= .*(Math\.random\(\)|Date\.now\(\))/.test(line) && !/useState\(\(\)|useRef|=> /.test(line)) bad.push(`${rel}:${i + 1} ${line.trim()}`);
    });
  });
  ['app', 'components'].forEach(walk);
  assert.deepEqual(bad, []);
});
