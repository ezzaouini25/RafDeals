// Text typed in admin is shown as stored. These changes are made while the page is
// written; the database is not touched.

import { SITE_URL } from './seo';

// A page has one h1 (its title), so an h1 inside the text becomes an h2
const demoteH1 = (html: string) => html.replace(/<(\/?)h1(?=[\s/>])/gi, '<$1h2');

// An opening <a> tag, allowing ">" inside a quoted value
const LINK_TAG = /<a(?=[\s/])((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const ATTRIBUTE = /([^\s=/>"']+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g;

// A link to a shop or any other business may pay us, so it is marked as paid
const OUTSIDE_REL = 'sponsored nofollow noopener noreferrer';
// A link to an authority or a reference page is only a source: no paid marker
const REFERENCE_REL = 'nofollow noopener noreferrer';
const OWN_HOST = new URL(SITE_URL).hostname;

// Web addresses that end like this are public bodies, whoever the page belongs to
const REFERENCE_ENDINGS = ['.gov', '.edu', '.gov.uk', '.europa.eu'];
// Regulators, standard setters and reference or news sites, as a whole domain and its sub-domains
export const REFERENCE_SITES = [
  'fca.org.uk', 'bankofengland.co.uk', 'ico.org.uk', 'ofcom.org.uk', 'moneyhelper.org.uk', 'financial-ombudsman.org.uk',
  'nhs.uk', 'naic.org', 'finra.org', 'who.int', 'oecd.org', 'w3.org',
  'wikipedia.org', 'reuters.com', 'apnews.com', 'bbc.com', 'bbc.co.uk',
];

export function isReferenceHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return REFERENCE_ENDINGS.some((ending) => host.endsWith(ending))
    || REFERENCE_SITES.some((site) => host === site || host.endsWith(`.${site}`));
}

// The address a link goes to, when it leaves this site
function outsideUrl(href: string): URL | null {
  try {
    const url = new URL(href.replace(/&amp;/g, '&'), SITE_URL);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.hostname !== OWN_HOST && !url.hostname.endsWith(`.${OWN_HOST}`) ? url : null;
  } catch {
    return null;
  }
}

const attributesOf = (source: string) =>
  [...source.matchAll(ATTRIBUTE)].map(([whole, name, value]) => ({
    whole,
    name: name.toLowerCase(),
    value: (value ?? '').replace(/^(["'])([\s\S]*)\1$/, '$2'),
  }));

// A link that leaves the site opens in a new tab: a paid link for a shop or business, a plain
// nofollow link for an authority or reference page. Links to our own pages stay as they are.
const markOutsideLinks = (html: string) =>
  html.replace(LINK_TAG, (tag, source: string) => {
    const attributes = attributesOf(source);
    const href = attributes.find((a) => a.name === 'href')?.value;
    const url = href ? outsideUrl(href) : null;
    if (!url) return tag;
    const kept = attributes.filter((a) => a.name !== 'rel' && a.name !== 'target').map((a) => a.whole);
    return `<a ${kept.join(' ')} rel="${isReferenceHost(url.hostname) ? REFERENCE_REL : OUTSIDE_REL}" target="_blank">`;
  });

// True when the text holds at least one paid link (not a plain source link), so the page can
// say we may earn from it
export const hasSponsoredLinks = (html: string): boolean =>
  [...html.matchAll(LINK_TAG)].some(([, source]) => {
    const href = attributesOf(source).find((a) => a.name === 'href')?.value;
    const url = href ? outsideUrl(href) : null;
    return !!url && !isReferenceHost(url.hostname);
  });

export const prepareContent = (html: string | null | undefined): string => markOutsideLinks(demoteH1(html || ''));
