import type { MetadataRoute } from 'next';

const SITE_URL = 'https://rafdeals.com';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/api/admin', '/search'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}