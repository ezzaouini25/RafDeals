// Legal pages: one h1, a list of the headings, and tables that fit a phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

const prepare = (html, title) => loadTs('lib/legal-html.ts').prepareLegalHtml(html, title);
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('a stored h1 is shown as h2 and a heading equal to the title is not listed', () => {
  const { html, headings } = prepare('<h1>Privacy Policy</h1><p>Text</p><h1 class="x">Scope</h1>', 'Privacy Policy');
  assert.doesNotMatch(html, /<\/?h1/);
  assert.match(html, /<h2 id="privacy-policy">Privacy Policy<\/h2>/);
  assert.match(html, /<h2 id="scope" class="x">Scope<\/h2>/);
  assert.deepEqual(headings, [{ id: 'scope', text: 'Scope', level: 2 }]);
});

test('h2 and h3 get unique ids and plain text for the list', () => {
  const { html, headings } = prepare('<h2><strong>Data &amp; cookies</strong></h2><h3>Data &amp; cookies</h3><h2 id="own">Mine</h2>');
  assert.deepEqual(headings, [
    { id: 'data-cookies', text: 'Data & cookies', level: 2 },
    { id: 'data-cookies-2', text: 'Data & cookies', level: 3 },
    { id: 'own', text: 'Mine', level: 2 },
  ]);
  assert.match(html, /<h2 id="data-cookies"><strong>Data &amp; cookies<\/strong><\/h2>/);
  assert.equal(html.match(/id="own"/g).length, 1);
});

test('the words stay as they are, and tables get a scrolling box', () => {
  const source = '<p>Keep <em>every</em> word.</p><figure class="table"><table class="a"><tbody><tr><td>1</td></tr></tbody></table></figure>';
  const { html } = prepare(source);
  assert.equal(html.replace(/<div class="legal-table"[^>]*>|<\/div>/g, ''), source);
  assert.match(html, /<div class="legal-table" tabindex="0" role="region" aria-label="Table"><table class="a">/);
});

test('the legal page uses it, shows the date as a date and lists the headings', () => {
  const page = read('app/legal/[slug]/page.tsx');
  assert.match(page, /prepareLegalHtml\(page\.content, page\.title\)/);
  assert.match(page, /On this page/);
  assert.match(page, /<time /);
  assert.equal(page.match(/<h1[\s>]/g).length, 1);
});
