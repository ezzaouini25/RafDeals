// The visitor's cookie choice, and what may load because of it. No Google or advertising
// code is asked for until the stored choice is "accepted".

export type ConsentChoice = 'accepted' | 'rejected';

export const CONSENT_KEY = 'cookie-consent';
export const CONSENT_LIFETIME_MS = 180 * 24 * 60 * 60 * 1000; // about six months, then ask again
export const CONSENT_CHANGED = 'rafdeals:consent';
export const OPEN_COOKIE_SETTINGS = 'rafdeals:cookie-settings';

// The admin screens are for the site's own staff, not for visitors: no cookie banner there
export const isAdminPath = (pathname: string | null | undefined) =>
  pathname === '/admin' || Boolean(pathname?.startsWith('/admin/'));

interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

// The record is only the choice and when it was made: nothing about the visitor.
export function readConsent(storage: Store, now = Date.now()): ConsentChoice | null {
  try {
    const saved = JSON.parse(storage.getItem(CONSENT_KEY) ?? 'null');
    if (saved?.choice !== 'accepted' && saved?.choice !== 'rejected') return null;
    return typeof saved.at === 'number' && now - saved.at < CONSENT_LIFETIME_MS ? saved.choice : null;
  } catch {
    return null; // a value from the old banner, or storage is blocked
  }
}

export function writeConsent(storage: Store, choice: ConsentChoice, now = Date.now()): void {
  storage.setItem(CONSENT_KEY, JSON.stringify({ choice, at: now }));
}

// Google consent mode
export function consentSignals(granted: boolean) {
  const state = granted ? 'granted' : 'denied';
  return { analytics_storage: state, ad_storage: state, ad_user_data: state, ad_personalization: state };
}

// A part of an admin "header script" that waits for consent
export interface HeldNode {
  tag: string;
  attrs: Record<string, string>;
  children: (HeldNode | string)[];
}

export interface HeldScript {
  id: number;
  placement: string;
  nodes: (HeldNode | string)[];
}

function build(doc: Document, node: HeldNode | string): Node {
  if (typeof node === 'string') return doc.createTextNode(node);
  const element = doc.createElement(node.tag);
  for (const [name, value] of Object.entries(node.attrs)) element.setAttribute(name, value);
  // A script added by code runs in any order unless told otherwise
  if (node.tag === 'script' && !('async' in node.attrs)) (element as HTMLScriptElement).async = false;
  for (const child of node.children) element.appendChild(build(doc, child));
  return element;
}

const PLACEMENTS = ['head_open', 'head_close', 'body_open', 'body_close'];

function addHeldScripts(doc: Document, scripts: HeldScript[]) {
  for (const placement of PLACEMENTS) {
    const nodes = scripts.filter((s) => s.placement === placement).flatMap((s) => s.nodes).map((n) => build(doc, n));
    if (placement === 'body_open') doc.body.prepend(...nodes);
    else for (const node of nodes) (placement.startsWith('head') ? doc.head : doc.body).appendChild(node);
  }
}

const TRACKING_COOKIE = /^(_ga|_gid|_gat|_gcl|__gads|__gpi|__eoi|_fbp)/;

// Removes the analytics and advertising cookies that this site's own domain holds
export function clearTrackingCookies(doc: { cookie: string }, hostname: string): void {
  const names = doc.cookie.split(';').map((pair) => pair.split('=')[0].trim()).filter((name) => TRACKING_COOKIE.test(name));
  const parts = hostname.split('.');
  const domains = ['', ...parts.slice(0, -1).map((_, i) => `; domain=.${parts.slice(i).join('.')}`)];
  for (const name of names) for (const domain of domains) doc.cookie = `${name}=; Max-Age=0; path=/${domain}`;
}

// Called on every page and whenever the choice changes
export function applyConsent(choice: ConsentChoice | null, win: any, doc: Document, gaId: string, held: HeldScript[]): void {
  if (choice !== 'accepted') {
    clearTrackingCookies(doc, win.location.hostname);
    // Loaded code cannot be unloaded: tell Google, then start the page again without it
    if (win.__consented) {
      win.__consented = false;
      win.gtag?.('consent', 'update', consentSignals(false));
      win.location.reload();
    }
    return;
  }
  if (win.__consented) return;
  win.__consented = true;

  win.dataLayer = win.dataLayer || [];
  // gtag.js reads the arguments object itself, not an array
  win.gtag = function gtag() {
    win.dataLayer.push(arguments);
  };
  win.gtag('consent', 'default', consentSignals(false));
  win.gtag('consent', 'update', consentSignals(true));
  win.gtag('js', new Date());
  win.gtag('config', gaId);

  const tag = doc.createElement('script');
  tag.async = true;
  tag.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
  doc.head.appendChild(tag);

  addHeldScripts(doc, held);
}

// Ad markup from the admin that runs code, opens a frame, calls an ad network or carries
// a tracking pixel is not put on the page without consent. A plain image banner is.
const NEEDS_CONSENT = [
  /<(script|iframe|object|embed|frame)\b/i,
  /<[a-z][^>]*\son[a-z]+\s*=/i,
  /(googlesyndication|doubleclick|googleadservices|googletagmanager|google-analytics|adnxs|amazon-adsystem|facebook\.net)/i,
  /<img\b[^>]*\b(width|height)\s*=\s*["']?[01](px)?["'\s/>]/i,
];

export const adNeedsConsent = (html: string | null | undefined): boolean =>
  NEEDS_CONSENT.some((pattern) => pattern.test(html || ''));
