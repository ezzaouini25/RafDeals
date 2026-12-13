// Prepares the stored text of a legal page for display. The words are not changed:
// headings get an id (for "On this page"), an h1 becomes an h2 so the page keeps one h1,
// and each table gets a box that scrolls sideways on small screens.

export interface LegalHeading {
  id: string;
  text: string;
  level: 2 | 3;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ndash: '–', mdash: '—' };

function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
      if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? whole;
      const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

const slugify = (text: string) =>
  text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'section';

export function prepareLegalHtml(source: string, pageTitle = ''): { html: string; headings: LegalHeading[] } {
  const headings: LegalHeading[] = [];
  const used = new Set<string>();

  const withHeadings = (source || '').replace(
    /<h([123])(\s[^>]*)?>([\s\S]*?)<\/h\1\s*>/gi,
    (_whole, tag: string, attributes: string = '', inner: string) => {
      const level = tag === '3' ? 3 : 2;
      const text = plainText(inner);
      const own = attributes.match(/\sid\s*=\s*(["'])(.*?)\1/i)?.[2];
      let id = own || slugify(text);
      for (let n = 2; used.has(id); n++) id = `${own || slugify(text)}-${n}`;
      used.add(id);

      // A heading that only repeats the page title is not listed again
      if (text && text.toLowerCase() !== pageTitle.trim().toLowerCase()) headings.push({ id, text, level });

      const rest = attributes.replace(/\sid\s*=\s*(["']).*?\1/i, '');
      return `<h${level} id="${id.replace(/"/g, '&quot;')}"${rest}>${inner}</h${level}>`;
    },
  );

  const html = withHeadings
    .replace(/<table(?=[\s>])/gi, '<div class="legal-table" tabindex="0" role="region" aria-label="Table"><table')
    .replace(/<\/table\s*>/gi, '</table></div>');

  return { html, headings };
}
