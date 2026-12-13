// The admin sign-in page is public. Anything filled in there is sent to every visitor.
// The failure messages below must never contain the values themselves.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadTs, root } from './load-ts.mjs';

const nodeRequire = createRequire(path.join(root, 'package.json'));
const React = nodeRequire('react');
const { renderToStaticMarkup } = nodeRequire('react-dom/server');
globalThis.React = React;

const FILE = 'app/admin/login/page.tsx';
const icons = new Proxy({}, { get: () => () => null });

test('the sign-in page is sent with an empty username and password', () => {
  const Page = loadTs(FILE, { 'lucide-react': icons }).default;
  const inputs = renderToStaticMarkup(React.createElement(Page)).match(/<input\b[^>]*>/g) || [];
  assert.equal(inputs.length, 2, 'expected the username field and the password field');

  const [username, password] = inputs;
  for (const [name, tag] of [['username', username], ['password', password]]) {
    assert.ok(!/\svalue="[^"]/i.test(tag), `the ${name} field arrives filled in`);
  }
  assert.ok(/\sautocomplete="username"/i.test(username), 'the username field needs autoComplete="username"');
  assert.ok(/\sautocomplete="current-password"/i.test(password), 'the password field needs autoComplete="current-password"');
});

test('the sign-in page never fills a field by itself after loading', () => {
  const source = fs.readFileSync(path.join(root, FILE), 'utf8');
  for (const setter of ['setIdentifier', 'setPassword']) {
    assert.ok(!new RegExp(`${setter}\\(\\s*(['"\`])(?!\\1)`).test(source), `${setter} is called with a written value`);
  }
});

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('the review form starts with no stars chosen and asks for a rating', () => {
  const Reviews = loadTs('components/ui/Reviews.tsx', {
    'lucide-react': icons,
    '@/app/actions/review': {},
    '@/lib/use-browser': { useDeviceFingerprint: () => '' },
  }).default;
  const html = renderToStaticMarkup(React.createElement(Reviews, { offerId: 1, initialReviews: [] }));
  assert.match(html, /Choose a rating/);
  assert.doesNotMatch(html, /[1-5](<!-- -->)? \/ 5/);
  assert.match(read('components/ui/Reviews.tsx'), /if \(!formData\.rating\)/);
});

test('the story form starts with no gender and no stars chosen', () => {
  const source = read('components/sections/TestimonialForm.tsx');
  assert.doesNotMatch(source, /setGender\] = useState[^;]*\('(fe)?male'\)|setGender\('(fe)?male'\);/);
  assert.doesNotMatch(source, /setRating\] = useState\([1-5]\)|setRating\([1-5]\)/);
  assert.match(source, /if \(!rating\)/);
  assert.match(source, /name="gender"[^>]*required|required[^>]*name="gender"/);
});

test('the new advert form starts with an empty code field', () => {
  const written = read('app/admin/ads/page.tsx').match(/ad_code:\s*(['"`])(?:(?!\1).)+\1/g) || [];
  assert.equal(written.length, 0, 'the ad code field is filled in by the code');
});

test('the database connection has no built-in user name', () => {
  assert.ok(!/DB_USER\s*(\|\||\?\?)/.test(read('lib/mysql.ts')), 'lib/mysql.ts has a default database user');
});
