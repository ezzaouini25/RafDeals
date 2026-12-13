// The structured data of the pages. It states only what the page shows: no ratings, no
// reviews, no price or availability of things sold by someone else.
import { CONTACT_EMAIL, SITE_NAME, SITE_URL, absoluteUrl } from './seo';

const WEBSITE = { '@id': `${SITE_URL}#website` };

// ISO 8601 with a time zone, e.g. 2026-11-20T10:00:00+00:00. A stored time with no zone
// of its own is read as UTC, the zone of the database server.
export function isoDate(value: unknown): string | undefined {
  if (!value) return undefined;
  let date = value as Date;
  if (!(value instanceof Date)) {
    let text = String(value).trim().replace(' ', 'T');
    if (!text.includes('T')) text += 'T00:00:00';
    date = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(text) ? text : `${text}Z`);
  }
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString().replace(/\.\d{3}Z$/, '+00:00');
}

export const organization = {
  '@type': 'Organization',
  '@id': `${SITE_URL}#organization`,
  name: SITE_NAME,
  url: SITE_URL,
  logo: { '@type': 'ImageObject', url: `${SITE_URL}/img/logo.png`, width: 500, height: 500 },
  contactPoint: {
    '@type': 'ContactPoint',
    email: CONTACT_EMAIL,
    contactType: 'customer service',
    availableLanguage: ['English'],
  },
};

export const website = (description: string) => ({
  '@type': 'WebSite',
  ...WEBSITE,
  url: SITE_URL,
  name: SITE_NAME,
  description,
  inLanguage: 'en-US',
});

// Pairs of name and path, after "Home"
export function breadcrumbs(path: string, trail: [string, string][]) {
  return {
    '@type': 'BreadcrumbList',
    '@id': `${SITE_URL}${path}#breadcrumb`,
    itemListElement: [['Home', ''], ...trail].map(([name, address], index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name,
      item: `${SITE_URL}${address}`,
    })),
  };
}

// Only the entries a page really lists
export function itemList(name: string, base: string, items: { slug: string; title: string }[]) {
  return {
    '@type': 'ItemList',
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: `${SITE_URL}${base}/${item.slug}`,
      name: item.title,
    })),
  };
}

export const graph = (...nodes: (object | null | false | undefined)[]) => ({
  '@context': 'https://schema.org',
  '@graph': nodes.filter(Boolean),
});

interface WebPageDetails {
  path: string;
  name: string;
  description?: string | null;
  type?: 'WebPage' | 'CollectionPage';
  image?: string | null;
  extra?: object;
}

export function webPage({ path, name, description, type = 'WebPage', image, extra }: WebPageDetails) {
  return {
    '@type': type,
    '@id': `${SITE_URL}${path}#webpage`,
    url: `${SITE_URL}${path}`,
    name,
    ...(description && { description }),
    isPartOf: WEBSITE,
    inLanguage: 'en-US',
    breadcrumb: { '@id': `${SITE_URL}${path}#breadcrumb` },
    ...(image !== undefined && { primaryImageOfPage: { '@type': 'ImageObject', url: absoluteUrl(image) } }),
    ...extra,
  };
}

// A list page: the page itself and the items it shows first
export function listPage(path: string, label: string, name: string, description: string, items: { slug: string; title: string }[]) {
  return graph(
    webPage({
      path,
      name,
      description,
      type: 'CollectionPage',
      extra: items.length > 0 ? { mainEntity: itemList(label, path, items) } : undefined,
    }),
    breadcrumbs(path, [[label, path]]),
  );
}
