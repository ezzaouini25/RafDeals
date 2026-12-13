// Run: node --test scripts/tests/admin-design.test.mjs
//
// The admin look of Phase 5B: the role badge, the menu per role, the dialog, the toast,
// the pagination and the tables (sticky header, cards on a phone).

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
const h = React.createElement;
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const walk = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? walk(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`]);

test('the admin header always shows the role of the signed-in account', () => {
  const source = read('components/admin/AdminHeader.tsx');
  assert.match(source, /You are signed in as/);
  assert.match(source, /\{userRole\}\s*<\/span>/);
});

test('the menu shows only what the role may use', () => {
  const { menuItems } = loadTs('components/admin/menu.ts', {
    'lucide-react': new Proxy({}, { get: () => () => null }),
  });
  const can = (allowed) => (permission) => allowed.includes(permission);
  const editor = menuItems({ role: 'editor', rolesActive: true, can: can(['content.edit']) }).map((item) => item.href);
  const owner = menuItems({ role: 'owner', rolesActive: true, can: () => true }).map((item) => item.href);
  assert.ok(owner.length > editor.length);
  assert.ok(!editor.includes('/admin/users'));
  assert.ok(owner.includes('/admin/users'));
});

test('the dialog is announced with its title, closes with Escape, and its close button is 44 px', () => {
  const modal = loadTs('components/admin/Modal.tsx', {}).default;
  const markup = renderToStaticMarkup(h(modal, { isOpen: true, onClose() {}, title: 'Delete it?' }, h('p', null, 'Sure?')));
  assert.match(markup, /role="dialog"/);
  assert.match(markup, /aria-modal="true"/);
  assert.match(markup, /aria-labelledby="([^"]+)"/);
  assert.match(markup, /aria-label="Close"/);
  assert.match(markup, /h-11 w-11/);
  assert.equal(renderToStaticMarkup(h(modal, { isOpen: false, onClose() {}, title: 'x' })), '');
  assert.match(read('components/admin/Modal.tsx'), /'Escape'/);
});

test('every admin toast is announced, readable (dark enough for white text) and fits a phone', () => {
  const files = walk('app/admin').filter((file) => file.endsWith('.tsx') && /^function Toast/m.test(read(file)));
  assert.ok(files.length >= 19, `found ${files.length}`);
  for (const file of files) {
    const source = read(file);
    assert.match(source, /role=\{type === 'error' \? 'alert' : 'status'\}/, file);
    assert.match(source, /left-4 right-4 sm:left-auto/, file);
    assert.doesNotMatch(source, /#2ecc71|#e74c3c|#3498db|#f1c40f/, `${file}: light colours under white text`);
    assert.match(source, /h-11 w-11/, `${file}: 44 px close button`);
  }
});

test('the toast colours reach WCAG AA (4.5:1) with white text', () => {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (hex) => 1.05 / (luminance(hex) + 0.05);
  for (const colour of ['#15803d', '#b91c1c', '#1d4ed8', '#a16207']) assert.ok(ratio(colour) >= 4.5, `${colour} ${ratio(colour).toFixed(2)}`);
});

test('the admin pagination has labelled 44 px buttons and marks the current page', () => {
  const markup = renderToStaticMarkup(h(loadTs('components/admin/Pagination.tsx', {}).default, { currentPage: 2, totalPages: 4, totalItems: 80, pageSize: 20, onPageChange() {} }));
  assert.match(markup, /aria-label="Previous page"/);
  assert.match(markup, /aria-label="Next page"/);
  assert.match(markup, /aria-current="page"/);
  assert.doesNotMatch(markup, /\sp-1\.5/);
});

test('tables get a sticky header and turn into cards under 768 px', () => {
  const css = read('app/globals.css');
  assert.match(css, /\.admin-main table thead th\s*\{[^}]*position: sticky/);
  assert.match(css, /@media \(max-width: 767px\)[\s\S]*table\[data-cards\] tbody tr\s*\{[^}]*display: block/);
  assert.match(css, /attr\(data-label\)/);
  assert.match(read('app/admin/layout.tsx'), /<TableCards targetId="admin-main" \/>/);
  assert.match(read('app/admin/layout.tsx'), /id="admin-main" className="admin-main/);
});

test('the table labeller copies each header onto the cells below it', () => {
  const { labelTables } = loadTs('components/admin/TableCards.tsx', { react: { useEffect() {} } });
  const makeCell = (tag, text, colSpan = 1) => {
    const attrs = {};
    return { tagName: tag, textContent: text, colSpan, attrs, getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; } };
  };
  const heads = [makeCell('TH', ' Title '), makeCell('TH', 'Status')];
  const cells = [makeCell('TD', 'A'), makeCell('TD', 'On')];
  const empty = makeCell('TD', 'none', 2);
  const tableAttrs = {};
  const table = {
    setAttribute: (k, v) => { tableAttrs[k] = v; },
    querySelectorAll: (selector) => (selector === 'thead th' ? heads : [{ children: cells }, { children: [empty] }]),
  };
  const HTMLTableCellElement = class {};
  for (const cell of [...cells, empty]) Object.setPrototypeOf(cell, HTMLTableCellElement.prototype);
  globalThis.HTMLTableCellElement = HTMLTableCellElement;
  labelTables({ querySelectorAll: () => [table] });
  assert.equal(cells[0].attrs['data-label'], 'Title');
  assert.equal(cells[1].attrs['data-label'], 'Status');
  assert.equal(empty.attrs['data-label'], undefined, 'a cell that spans the row has no label');
  assert.ok('data-cards' in tableAttrs);
});

test('the sidebar marks Dashboard only on /admin, and every link is 44 px tall', () => {
  const source = read('components/admin/AdminSidebar.tsx');
  assert.match(source, /item\.href === '\/admin' \? pathname === '\/admin'/);
  assert.match(source, /aria-current=\{isActive \? 'page' : undefined\}/);
  assert.match(source, /flex min-h-11 items-center gap-3/);
});

test('the admin header title is not a heading, so a page keeps exactly one h1', () => {
  assert.doesNotMatch(read('components/admin/AdminHeader.tsx'), /<h1/);
});

test('text fields keep a focus ring even when a class removes the outline', () => {
  const css = read('app/globals.css');
  assert.match(css, /input:not\(\[type="checkbox"\], \[type="radio"\], \[type="hidden"\]\):focus-visible[\s\S]*?outline: 2px solid #2563eb !important/);
});
