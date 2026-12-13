// Splits an admin "header script" in two: tags that only describe the page (verification
// meta tags, styles, structured data) are written into the HTML; everything that can run,
// load something or set a cookie waits for consent (see components/ConsentLoader.tsx).
import { htmlToDOM } from 'html-react-parser';
import type { HeldNode, HeldScript } from './consent';

interface StoredScript {
  id: number;
  placement: string;
  raw_code?: string | null;
  payload?: unknown;
}

const element = (name: string, attribs: Record<string, string>, text = ''): any => ({
  type: 'tag',
  name,
  attribs,
  children: text ? [{ type: 'text', data: text }] : [],
});

const attributes = (values: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([, value]) => value !== undefined && value !== null && value !== false)
      .map(([name, value]) => [name, value === true ? '' : String(value)]),
  );

function describesOnly(node: any): boolean {
  const attribs: Record<string, string> = node.attribs ?? {};
  if (Object.keys(attribs).some((name) => name.toLowerCase().startsWith('on'))) return false;
  if (node.name === 'meta') return attribs['http-equiv']?.toLowerCase() !== 'refresh';
  if (node.name === 'link') {
    const relative = /^\/(?!\/)/.test(attribs.href ?? '');
    return relative || ['canonical', 'alternate', 'me', 'author', 'publisher'].includes((attribs.rel ?? '').toLowerCase());
  }
  if (node.name === 'style') return !/@import|url\(\s*["']?(https?:)?\/\//i.test((node.children ?? []).map((c: any) => c.data).join(''));
  return node.name === 'script' && attribs.type?.toLowerCase() === 'application/ld+json';
}

const held = (node: any): HeldNode | string =>
  node.type === 'text'
    ? node.data
    : {
        tag: node.name,
        attrs: { ...node.attribs },
        children: (node.children ?? []).filter((child: any) => child.type !== 'comment').map(held),
      };

function storedNodes(script: StoredScript): any[] {
  if (script.raw_code) return htmlToDOM(script.raw_code) as any[];
  if (!script.payload) return [];
  try {
    const payload: any = typeof script.payload === 'string' ? JSON.parse(script.payload) : script.payload;
    if (payload.type === 'meta') return [element('meta', attributes({ name: payload.name, content: payload.content }))];
    if (payload.type === 'link') {
      return [element('link', attributes({ rel: payload.rel, href: payload.href, crossorigin: payload.crossOrigin }))];
    }
    if (payload.type === 'script') {
      return [element('script', attributes({ src: payload.src, async: !!payload.async, defer: !!payload.defer }), payload.innerHTML || '')];
    }
  } catch {
    console.error(`Header script ${script.id} has an invalid payload`); // the parse error would quote it
  }
  return [];
}

export function splitHeaderScript(script: StoredScript): { page: any[]; held: (HeldNode | string)[] } {
  // <noscript> is dropped: it only acts without JavaScript, where nobody can accept
  const nodes = storedNodes(script).filter(
    (n) => n.type !== 'comment' && n.type !== 'directive' && n.name !== 'noscript' && !(n.type === 'text' && !n.data.trim()),
  );
  return {
    page: nodes.filter(describesOnly),
    held: nodes.filter((n) => !describesOnly(n)).map(held),
  };
}

export function heldScripts(scripts: StoredScript[]): HeldScript[] {
  return scripts
    .map((script) => ({ id: script.id, placement: script.placement, nodes: splitHeaderScript(script).held }))
    .filter((script) => script.nodes.length > 0);
}
