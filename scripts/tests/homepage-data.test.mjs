// Testimonials and form categories arrive with the homepage, and the block check runs
// only when a form is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadTs, root } from './load-ts.mjs';

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');

function loadQueries(execute) {
  return loadTs('lib/queries.ts', { react: { cache: (fn) => fn }, './db': { __esModule: true, default: { execute } } });
}

test('approved testimonials: only the fields the cards show', async () => {
  let sql = '';
  const queries = loadQueries(async (text) => { sql = text.replace(/\s+/g, ' '); return [[{ id: 1 }]]; });
  assert.equal((await queries.getApprovedTestimonials()).length, 1);
  assert.match(sql, /WHERE type = 'testimonial' AND is_approved = 1 ORDER BY created_at DESC LIMIT 50/);
  assert.doesNotMatch(sql, /\*|email|ip_address|fingerprint|image_path/);
});

test('a failed testimonial query throws at run time, so the old homepage stays', async () => {
  const queries = loadQueries(async () => { throw new Error('down'); });
  await assert.rejects(() => queries.getApprovedTestimonials(), /down/);
});

test('the testimonials section gets its data as props and loads nothing itself', () => {
  const component = read('components/sections/Testimonials.tsx');
  assert.doesNotMatch(component, /getTestimonials|getPublicCategories/);
  assert.match(read('app/page.tsx'), /<Testimonials testimonials=\{testimonials\} categories=\{categories\}/);
  for (const name of ['Sarah Jenkins', 'Marcus Chen', 'Emily Henderson']) assert.ok(component.includes(name), name);
});

for (const file of ['components/sections/TestimonialForm.tsx', 'components/ui/Reviews.tsx', 'app/blog/[slug]/CommentsSection.tsx', 'app/contact/page.tsx']) {
  test(`${file}: no block check on page load`, () => {
    const source = read(file);
    // Effects run on page load; none of them may call the server action.
    const effects = source.match(/useEffect\(\(\) => \{[\s\S]*?\n  \}, \[[^\]]*\]\);/g) ?? [];
    for (const effect of effects) assert.doesNotMatch(effect, /checkUserBlocked|checkBlock\(/);
    assert.equal(source.match(/checkUserBlocked\(/g).length, 1);
    assert.ok(source.match(/checkBlock\(\)/g).length >= 2, 'used when the form opens and on submit');
  });
}
