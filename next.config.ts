import type { NextConfig } from 'next';
import bundleAnalyzer from '@next/bundle-analyzer';

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
});

// Real Blob store host — matches the URL returned by @vercel/blob put()
// (from upload logs: https://6dpfjhdiswxegllu.public.blob.vercel-storage.com/...)
const BLOB_HOST =
  process.env.BLOB_STORE_HOST || '6dpfjhdiswxegllu.public.blob.vercel-storage.com';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Send the page metadata (title, description, ...) with the page for every browser. Next.js
  // streams it after the page unless the visitor looks like a search or link-preview bot. On
  // pages made on request (/search) that stream sometimes finished while React was taking over
  // the page, and the browser logged hydration error #418. A bot-style answer for everyone
  // removes the race; it only affects pages made on request, whose first bytes wait a moment.
  htmlLimitedBots: /.*/,
  // Testimonial photos go through a server action. The default limit is 1 MB.
  experimental: {
    serverActions: { bodySizeLimit: '4mb' },
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'picsum.photos', port: '', pathname: '/**' },
      { protocol: 'https', hostname: 'images.unsplash.com', port: '', pathname: '/**' },
      { protocol: 'https', hostname: BLOB_HOST, port: '', pathname: '/**' },
    ],
  },
  async redirects() {
    return [
      { source: '/about', destination: '/legal/about-rafdeals', statusCode: 301 },
      // The Guides category is being removed
      { source: '/blog/category/guides', destination: '/blog', statusCode: 301 },
      // One page, not two: the Rakuten bonus lives on the offer page (the deal copy is switched off
      // by docs/db-edits/AFTER-DEPLOY-rakuten-duplicate.json)
      {
        source: '/deals/rakuten-100-cashback-bonus-2026-step-by-step-new-member-guide',
        destination: '/offers/rakuten-100-cashback-bonus-2026-step-by-step-new-member-guide',
        statusCode: 301,
      },
    ];
  },
  async headers() {
    const noindex = [{ key: 'X-Robots-Tag', value: 'noindex' }];
    return [
      // Never in a search index: the admin screens and the API
      { source: '/admin/:path*', headers: noindex },
      { source: '/api/:path*', headers: noindex },
      {
        // Uploaded files (see the /uploads rewrite below): browsers must not guess their type
        source: '/uploads/:path*',
        headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/uploads/:path*',
        destination: `https://${BLOB_HOST}/uploads/:path*`,
      },
    ];
  },
  output: 'standalone',
  transpilePackages: ['motion'],
  webpack: (config, { dev }) => {
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }

    config.ignoreWarnings = [
      ...(config.ignoreWarnings || []),
      /Module not found in bundle: \.\/flags\/Canada\.tsx/,
      /Module not found in bundle: \.\/flags\/United States\.tsx/,
    ];

    return config;
  },
};

export default withBundleAnalyzer(nextConfig);