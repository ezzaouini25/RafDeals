// One place for the address of the site and for the title, description, canonical and
// social tags of a page.
import type { Metadata } from 'next';

export const SITE_URL = 'https://rafdeals.com';
export const SITE_NAME = 'RafDeals';
export const CONTACT_EMAIL = 'contact@rafdeals.com';
export const OG_IMAGE = '/img/og-default.jpg';
export const ABOUT_URL = `${SITE_URL}/legal/about-rafdeals`;

// A stored image path as a full address; without one, the default picture
export function absoluteUrl(path?: string | null): string {
  const value = path || OG_IMAGE;
  if (/^https?:\/\//i.test(value)) return value;
  return `${SITE_URL}${value.startsWith('/') ? '' : '/'}${value}`;
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&nbsp;': ' ', '&quot;': '"', '&#39;': "'", '&rsquo;': '’', '&lt;': '<', '&gt;': '>' };

// Plain text of at most `max` characters, cut between words
export function summary(text: string | null | undefined, max = 155): string {
  const plain = (text || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[#a-z0-9]+;/gi, (entity) => ENTITIES[entity.toLowerCase()] ?? ' ')
    .replace(/\[(offer|deal):[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(' ', max - 1)).replace(/[\s,;:.–-]+$/, '')}…`;
}

// A title typed with the brand already on it must not get it twice
export const withoutBrand = (title: string): string => title.replace(/\s*[|\-–—:]\s*raf ?deals(\.com)?\s*$/i, '').trim();

interface PageDetails {
  title: string;
  description: string;
  path: string; // '' for the home page; never with a query string or a closing slash
  image?: string | null;
  index?: boolean;
  article?: { publishedTime?: string; modifiedTime?: string; authors?: string[] };
}

export function pageMetadata({ title, description, path, image, index = true, article }: PageDetails): Metadata {
  const full = `${withoutBrand(title)} | ${SITE_NAME}`;
  const url = `${SITE_URL}${path}`;
  const picture = absoluteUrl(image);

  return {
    title: { absolute: full },
    description,
    alternates: { canonical: url },
    openGraph: {
      title: full,
      description,
      url,
      siteName: SITE_NAME,
      locale: 'en_US',
      ...(article ? { type: 'article', ...article } : { type: 'website' }),
      images: [{ url: picture, alt: withoutBrand(title) }],
    },
    twitter: { card: 'summary_large_image', title: full, description, images: [picture] },
    ...(!index && { robots: { index: false, follow: true } }),
  };
}
