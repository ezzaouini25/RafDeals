// The analysis of scripts/audit-content.mjs: plain functions over rows that were already read,
// so they run in tests with no database. Nothing here connects to anything.

export const RISKY_PHRASES = [
  'guaranteed', 'risk-free', 'risk free', 'free money', 'easy money', 'get rich', 'earn $',
  '100%', 'no risk', 'instant cash', 'secret', 'hack',
];
export const STANDARD_LEGAL = ['terms-of-service', 'privacy-policy', 'cookie-policy', 'affiliate-disclosure', 'financial-disclaimer', 'about-rafdeals'];
const THIN_WORDS = { offers: 120, deals: 100, articles: 300, legal_pages: 150 };
const MAX_REPORTED_PAIRS = 40;

const text = (html) => String(html ?? '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
export const wordCount = (html) => { const t = text(html); return t ? t.split(' ').length : 0; };
const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const flag = (v) => v === 1 || v === true || v === '1';

// Each hit is { phrase, snippet, negated }: "not guaranteed" and "no guarantee" are honest
// wording, so a negated hit is only a note, not a problem to fix.
export function riskyHits(html) {
  const t = text(html);
  const hits = [];
  for (const phrase of RISKY_PHRASES) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = /[a-z]$/i.test(phrase) ? new RegExp(`(^|[^a-z])(${escaped})(?![a-z])`, 'gi') : new RegExp(`()(${escaped})`, 'gi');
    for (const m of t.matchAll(re)) {
      const at = m.index + m[1].length;
      const before = t.slice(Math.max(0, at - 40), at).toLowerCase();
      hits.push({
        phrase,
        negated: /\b(not|never|no|isn't|aren't|nor|without|cannot|can't|don't|doesn't|neither|nothing|none)\s+(\w+\s+){0,2}$/.test(before),
        snippet: t.slice(Math.max(0, at - 35), at + phrase.length + 35),
      });
      break;
    }
  }
  return hits;
}
export function riskyPhrases(html) {
  return riskyHits(html).map((h) => h.phrase);
}

// A brand spelled other than RafDeals ("Raf Deals", "rafdeal", "RAFDEALS"); web addresses and
// mail addresses are fine.
export function brandSpellings(html) {
  const out = [];
  for (const m of text(html).matchAll(/(?<![@./\w-])raf[ -]?deals?(?![\w-]|\.[a-z])/gi)) {
    if (m[0] !== 'RafDeals') out.push(m[0]);
  }
  return [...new Set(out)];
}

export function externalLinksWithoutMarker(html) {
  const bad = [];
  for (const m of String(html ?? '').matchAll(/<a\s[^>]*>/gi)) {
    const tag = m[0];
    const href = tag.match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href || !/^https?:\/\//i.test(href) || /^https?:\/\/(www\.)?rafdeals\.com/i.test(href)) continue;
    const rel = tag.match(/rel\s*=\s*["']([^"']*)["']/i)?.[1] ?? '';
    if (!/\b(sponsored|nofollow)\b/i.test(rel)) bad.push(href.slice(0, 80));
  }
  return bad;
}

const imagesWithoutAlt = (html) => [...String(html ?? '').matchAll(/<img\b[^>]*>/gi)].filter((m) => !/\balt\s*=\s*["'][^"']+["']/i.test(m[0])).length;
const brokenLegalLinks = (html) => [...new Set([...String(html ?? '').matchAll(/["'(\s](\/lega\/[a-z0-9-]*)/gi)].map((m) => m[1]))];

function shingles(html) {
  const words = text(html).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  const set = new Set();
  for (let i = 0; i + 5 <= words.length; i++) set.add(words.slice(i, i + 5).join(' '));
  return set;
}

// Pairs of items whose text mostly repeats
export function duplicatePairs(items, threshold = 0.6) {
  const sets = items.map((item) => shingles(item.content));
  const index = new Map();
  sets.forEach((set, i) => { for (const s of set) { if (!index.has(s)) index.set(s, []); index.get(s).push(i); } });
  const shared = new Map();
  for (const owners of index.values()) {
    if (owners.length < 2 || owners.length > 12) continue;
    for (let a = 0; a < owners.length; a++) for (let b = a + 1; b < owners.length; b++) {
      const key = owners[a] * 100000 + owners[b];
      shared.set(key, (shared.get(key) ?? 0) + 1);
    }
  }
  const pairs = [];
  for (const [key, common] of shared) {
    const a = Math.floor(key / 100000), b = key % 100000;
    if (sets[a].size < 20 || sets[b].size < 20) continue;
    const score = common / (sets[a].size + sets[b].size - common);
    if (score >= threshold) pairs.push({ a: items[a], b: items[b], score: Math.round(score * 100) });
  }
  return pairs.sort((x, y) => y.score - x.score).slice(0, MAX_REPORTED_PAIRS);
}

const WEIGHT = { 1: 100, 2: 20, 3: 4 };

export function analyse({ offers = [], deals = [], articles = [], categories = [], legalPages = [] }) {
  const findings = [];
  const add = (table, row, priority, kind, detail = '') => findings.push({
    table, id: row.id ?? null, title: row.title ?? row.name ?? '', slug: row.slug ?? '', priority, kind, detail,
  });
  const tables = { offers, deals, articles };
  const info = { missingColumns: [] };

  const catIds = new Set(categories.map((c) => c.id));
  const summaries = [];

  for (const [table, rows] of Object.entries(tables)) {
    const columns = new Set(Object.keys(rows[0] ?? {}));
    const titles = new Map(), metaTitles = new Map(), metas = new Map();
    for (const row of rows) {
      const active = flag(row.is_active);
      const body = row.content;
      const all = [row.title, row.description, body, row.meta_title, row.meta_description].join(' ');
      const words = wordCount(body);
      summaries.push({ table, id: row.id, title: row.title ?? '', slug: row.slug ?? '', status: active ? 'active' : 'inactive', words, titleLength: String(row.meta_title ?? row.title ?? '').length, descriptionLength: String(row.meta_description ?? '').length, views: Number(row.views ?? 0) });

      if (!norm(row.title)) add(table, row, 1, 'missing title');
      const risky = riskyHits(all);
      const live = risky.filter((h) => !h.negated);
      if (live.length) add(table, row, active ? 1 : 3, 'risky phrase', live.map((h) => `"${h.phrase}" in: …${h.snippet}…`).join(' | '));
      const honest = risky.filter((h) => h.negated);
      if (honest.length) add(table, row, 3, 'risky phrase, negated (probably fine)', honest.map((h) => `"${h.phrase}" in: …${h.snippet}…`).join(' | '));
      const spellings = brandSpellings(all);
      if (spellings.length) add(table, row, 2, 'brand spelling', spellings.join(', '));
      const links = externalLinksWithoutMarker(body);
      if (links.length) add(table, row, 3, 'external link without sponsored marker', `(the page adds the marker when it shows the text) ${links.slice(0, 3).join(' ; ')}`);
      const alt = imagesWithoutAlt(body);
      if (alt) add(table, row, 3, 'image without alt text', `${alt} image${alt === 1 ? '' : 's'}`);
      if (words < THIN_WORDS[table]) add(table, row, active ? 2 : 3, 'thin text', `${words} words`);
      if (!norm(row.meta_description)) add(table, row, 2, 'missing meta description');
      else if (row.meta_description.length < 120 || row.meta_description.length > 155) add(table, row, 3, 'meta description length', `${row.meta_description.length} characters (aim 120-155)`);
      const mt = row.meta_title ? String(row.meta_title) : '';
      if (!mt) add(table, row, 3, 'missing meta title');
      else if (mt.length < 50 || mt.length > 60) add(table, row, 3, 'meta title length', `${mt.length} characters (aim 50-60)`);
      if (row.category_id == null || !catIds.has(row.category_id)) add(table, row, 2, 'missing category', row.category_id == null ? 'none set' : `id ${row.category_id} does not exist`);
      if (table !== 'articles') {
        if ('expires_at' in row && table === 'deals' && !row.expires_at) add(table, row, 3, 'missing end date');
        if ('main_condition' in row && !norm(row.main_condition)) add(table, row, 2, 'missing main condition');
        if ('payment_methods' in row && table === 'offers' && !norm(row.payment_methods)) add(table, row, 3, 'missing payment methods');
        if ('requirements' in row && !norm(row.requirements)) add(table, row, 3, 'missing terms (requirements)');
      }
      for (const [map, value] of [[titles, row.title], [metaTitles, row.meta_title], [metas, row.meta_description]]) {
        const key = norm(value);
        if (key) { if (!map.has(key)) map.set(key, []); map.get(key).push(row); }
      }
    }
    for (const [map, kind] of [[titles, 'duplicate title'], [metaTitles, 'duplicate meta title'], [metas, 'duplicate meta description']]) {
      for (const group of map.values()) if (group.length > 1) for (const row of group) add(table, row, kind === 'duplicate title' ? 1 : 2, kind, `same as ${group.filter((r) => r !== row).map((r) => `#${r.id}`).join(', ')}`);
    }
    if (rows.length) for (const col of ['expires_at', 'main_condition', 'requirements', 'payment_methods', 'reward_type']) {
      if (table !== 'articles' && !columns.has(col)) info.missingColumns.push(`${table}.${col}`);
    }
  }

  // thin or duplicated text across offers, deals and articles
  const all = [...offers.map((r) => ({ ...r, table: 'offers' })), ...deals.map((r) => ({ ...r, table: 'deals' })), ...articles.map((r) => ({ ...r, table: 'articles' }))];
  const pairs = duplicatePairs(all);
  for (const pair of pairs) {
    for (const [one, other] of [[pair.a, pair.b], [pair.b, pair.a]]) add(one.table, one, 1, 'duplicated text', `${pair.score}% the same as ${other.table} #${other.id} "${String(other.title).slice(0, 50)}"`);
  }

  // categories with nothing in them
  const usage = new Map();
  for (const row of all) if (flag(row.is_active) && row.category_id != null) usage.set(`${row.category_id}:${row.table}`, (usage.get(`${row.category_id}:${row.table}`) ?? 0) + 1);
  const categoryCounts = categories.map((c) => {
    const count = { offers: usage.get(`${c.id}:offers`) ?? 0, deals: usage.get(`${c.id}:deals`) ?? 0, articles: usage.get(`${c.id}:articles`) ?? 0 };
    return { id: c.id, name: c.name, slug: c.slug, active: flag(c.is_active), for_offers: flag(c.for_offers), for_deals: flag(c.for_deals), for_articles: flag(c.for_articles), ...count };
  });
  for (const c of categoryCounts) {
    if (!c.active) continue;
    const total = c.offers + c.deals + c.articles;
    if (total === 0) add('categories', c, 2, 'empty category', 'no active offer, deal or article');
    else if ((c.offers > 0 ? 1 : 0) + (c.deals > 0 ? 1 : 0) < 1 && c.articles === 0) add('categories', c, 3, 'empty category');
    if (!norm(c.name)) add('categories', c, 1, 'missing title', 'category without a name');
  }

  // legal pages
  const bySlug = new Map(legalPages.map((p) => [p.slug, p]));
  for (const slug of STANDARD_LEGAL) {
    const page = bySlug.get(slug);
    if (!page) add('legal_pages', { id: null, title: slug, slug }, 1, 'legal page missing', 'not in the database (the site shows a stand-in link)');
    else if (!flag(page.is_published)) add('legal_pages', page, 1, 'legal page unpublished');
  }
  for (const page of legalPages) {
    const body = [page.title, page.content, page.meta_title, page.meta_description].join(' ');
    const broken = brokenLegalLinks(page.content);
    if (broken.length) add('legal_pages', page, 1, 'broken legal link', broken.join(', '));
    if (/earnmoney/i.test(body)) add('legal_pages', page, 1, 'old brand name "earnmoney"');
    if (/support@/i.test(body)) add('legal_pages', page, 1, 'old contact address "support@"');
    const spellings = brandSpellings(body);
    if (spellings.length) add('legal_pages', page, 1, 'brand spelling', spellings.join(', '));
    const words = wordCount(page.content);
    if (words < THIN_WORDS.legal_pages) add('legal_pages', page, 2, 'thin text', `${words} words`);
    if ('meta_description' in page && !norm(page.meta_description)) add('legal_pages', page, 3, 'missing meta description');
    summaries.push({ table: 'legal_pages', id: page.id, title: page.title ?? '', slug: page.slug ?? '', status: flag(page.is_published) ? 'published' : 'unpublished', words, titleLength: String(page.meta_title ?? page.title ?? '').length, descriptionLength: String(page.meta_description ?? '').length, views: 0 });
  }

  // the best candidates: most priority-1 and 2 problems, busiest pages first
  const score = new Map();
  for (const f of findings) {
    if (f.id == null || f.table === 'categories') continue;
    const key = `${f.table}#${f.id}`;
    const s = score.get(key) ?? { table: f.table, id: f.id, title: f.title, slug: f.slug, points: 0, kinds: [] };
    s.points += WEIGHT[f.priority]; s.kinds.push(f.kind);
    score.set(key, s);
  }
  const views = new Map(summaries.map((s) => [`${s.table}#${s.id}`, s.views]));
  const candidates = [...score.values()]
    .map((c) => ({ ...c, kinds: [...new Set(c.kinds)], views: views.get(`${c.table}#${c.id}`) ?? 0 }))
    .sort((a, b) => b.points - a.points || b.views - a.views)
    .slice(0, 15);

  findings.sort((a, b) => a.priority - b.priority || a.table.localeCompare(b.table) || (a.id ?? 0) - (b.id ?? 0));
  const counts = {};
  for (const f of findings) counts[f.kind] = (counts[f.kind] ?? 0) + 1;
  return { findings, summaries, candidates, categoryCounts, counts, duplicatePairs: pairs, info };
}

// ---------------------------------------------------------------- the files

const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCsv(result) {
  const lines = ['priority,table,id,title,slug,problem,detail'];
  for (const f of result.findings) lines.push([f.priority, f.table, f.id ?? '', f.title, f.slug, f.kind, f.detail].map(csvCell).join(','));
  return lines.join('\n') + '\n';
}

export function toMarkdown(result, { date, limits }) {
  const L = [`# Content audit`, '', `Read on ${date}. Read-only: nothing was changed. At most ${limits.maxRows} rows were read per table.`, ''];
  L.push('## Rows read', '', '| Table | Rows |', '|---|---|');
  for (const [t, n] of Object.entries(limits.rows)) L.push(`| ${t} | ${n}${n >= limits.maxRows ? ' (limit reached)' : ''} |`);
  L.push('', '## Problems by kind', '', '| Problem | P1 | P2 | P3 | Total |', '|---|---|---|---|---|');
  const kinds = [...new Set(result.findings.map((f) => f.kind))];
  for (const kind of kinds) {
    const of = result.findings.filter((f) => f.kind === kind);
    L.push(`| ${kind} | ${of.filter((f) => f.priority === 1).length} | ${of.filter((f) => f.priority === 2).length} | ${of.filter((f) => f.priority === 3).length} | ${of.length} |`);
  }
  if (result.info.missingColumns.length) L.push('', `Columns not in the database yet (so not checked): ${[...new Set(result.info.missingColumns)].join(', ')}.`);
  L.push('', '## The 15 best candidates to fix first', '', '| # | Item | Views | Problems |', '|---|---|---|---|');
  result.candidates.forEach((c, i) => L.push(`| ${i + 1} | ${c.table} #${c.id} ${c.title.slice(0, 60)} (${c.slug}) | ${c.views} | ${c.kinds.join('; ')} |`));
  if (result.duplicatePairs.length) {
    L.push('', '## Duplicated text', '', '| Same by | First | Second |', '|---|---|---|');
    for (const p of result.duplicatePairs) L.push(`| ${p.score}% | ${p.a.table} #${p.a.id} ${String(p.a.title).slice(0, 50)} | ${p.b.table} #${p.b.id} ${String(p.b.title).slice(0, 50)} |`);
  }
  L.push('', '## Categories', '', '| Category | Slug | Active | Offers | Deals | Articles |', '|---|---|---|---|---|---|');
  for (const c of result.categoryCounts) L.push(`| ${c.name} | ${c.slug} | ${c.active ? 'yes' : 'no'} | ${c.offers} | ${c.deals} | ${c.articles} |`);
  for (const priority of [1, 2, 3]) {
    const of = result.findings.filter((f) => f.priority === priority);
    L.push('', `## Priority ${priority} (${of.length})`, '');
    if (!of.length) { L.push('Nothing found.'); continue; }
    L.push('| Item | Problem | Detail |', '|---|---|---|');
    for (const f of of) L.push(`| ${f.table} #${f.id ?? '-'} ${String(f.title).slice(0, 50).replace(/\|/g, '/')} (${f.slug}) | ${f.kind} | ${String(f.detail).replace(/\|/g, '/')} |`);
  }
  L.push('', '## All items', '', '| Table | Id | Title | Slug | Status | Words | Title length | Description length |', '|---|---|---|---|---|---|---|---|');
  for (const s of result.summaries) L.push(`| ${s.table} | ${s.id} | ${String(s.title).slice(0, 50).replace(/\|/g, '/')} | ${s.slug} | ${s.status} | ${s.words} | ${s.titleLength} | ${s.descriptionLength} |`);
  return L.join('\n') + '\n';
}
