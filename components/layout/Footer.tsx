'use client';

import Link from 'next/link';
import Image from '@/components/ui/SiteImage';
import { LEGAL_PAGES } from '@/lib/legal-pages';
import NewsletterSubscribe from '@/components/ui/NewsletterSubscribe';
import { Category } from '@/types';
import { OPEN_COOKIE_SETTINGS } from '@/lib/consent';

interface FooterProps {
  offerCategories?: Category[];
  articleCategories?: Category[];
  dealCategories?: Category[];
  legalPages?: { slug: string; title?: string }[];
  // The year, decided on the server, so the browser shows the same one
  year: number;
}

const pages = [
  { href: '/', label: 'Home' },
  { href: '/blog', label: 'Blog' },
  { href: '/offers', label: 'Offers' },
  { href: '/deals', label: 'Deals' },
  { href: '/contact', label: 'Contact' },
];

const getLegalLabel = (slug: string): string =>
  slug.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());

// The published pages, then any of the six standard pages the list did not bring
const withStandardPages = (pages: { slug: string; title?: string }[]) => [
  ...pages,
  ...LEGAL_PAGES.filter((standard) => !pages.some((page) => page.slug === standard.slug)),
];

export default function Footer({
  offerCategories = [],
  articleCategories = [],
  dealCategories = [],
  legalPages = [],
  year,
}: FooterProps) {
  return (
    <footer className="bg-navy text-white border-t border-navy/50">
      <div className="max-w-container mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-10">
          {/* Brand */}
          <div className="lg:col-span-2">
            <Link href="/" className="inline-block mb-4 group">
              <div className="h-10 flex items-center">
                <Image
                  src="/img/banner.png"
                  alt="RafDeals Logo"
                  width={180}
                  height={40}
                  className="object-contain h-full w-auto transition-transform group-hover:scale-105"
                  priority
                />
              </div>
            </Link>
            <p className="mt-4 text-sm text-gray-300 leading-relaxed max-w-sm">
              RafDeals lists offers and deals from partner companies. We state the main terms and show the date we last checked them, where we have one. We may earn a commission when you use our links.
            </p>
          </div>

          {/* Pages */}
          <div>
            <h4 className="font-semibold text-white mb-4 tracking-wide uppercase text-xs">Pages</h4>
            <ul className="space-y-2">
              {pages.map((link) => (
                <li key={link.label}>
                  <Link href={link.href} className="text-sm text-gray-300 hover:text-yellow transition-colors">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Offers — same array as Header */}
          <div>
            <h4 className="font-semibold text-white mb-4 tracking-wide uppercase text-xs">Offers</h4>
            <ul className="space-y-2">
              {offerCategories.map((category) => (
                <li key={`offer-${category.id}`}>
                  <Link
                    href={`/offers/category/${category.slug}`}
                    className="text-sm text-gray-300 hover:text-yellow transition-colors"
                  >
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Deals — same array as Header */}
          <div>
            <h4 className="font-semibold text-white mb-4 tracking-wide uppercase text-xs">Deals</h4>
            <ul className="space-y-2">
              {dealCategories.map((category) => (
                <li key={`deal-${category.id}`}>
                  <Link
                    href={`/deals/category/${category.slug}`}
                    className="text-sm text-gray-300 hover:text-yellow transition-colors"
                  >
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Legal — extra data, only thing Footer specifically needs */}
          <div>
            <h4 className="font-semibold text-white mb-4 tracking-wide uppercase text-xs">Legal</h4>
            <ul className="space-y-2">
              {withStandardPages(legalPages).map((page) => (
                <li key={page.slug}>
                  <Link
                    href={`/legal/${page.slug}`}
                    className="text-sm text-gray-300 hover:text-yellow transition-colors"
                  >
                    {page.title || getLegalLabel(page.slug)}
                  </Link>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS))}
                  className="text-sm text-left text-gray-300 hover:text-yellow transition-colors"
                >
                  Cookie settings
                </button>
              </li>
            </ul>
          </div>
        </div>

        {/* Newsletter */}
        <div className="w-full border-t border-white/10 pt-10 pb-6 mt-12">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="max-w-lg">
              <h4 className="font-semibold text-white mb-2 tracking-wide uppercase text-sm">
                Join the RafDeals Newsletter
              </h4>
              <p className="text-sm text-gray-300 leading-relaxed">
                Get new offers and deals from our partners by email.
              </p>
            </div>
            <div className="w-full md:w-auto md:min-w-[400px]">
              <NewsletterSubscribe />
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-white/10 bg-black/20">
        <div className="max-w-container mx-auto px-4 sm:px-6 lg:px-8 py-6 flex items-center justify-center">
          <p className="text-sm text-gray-400 text-center">
            &copy; {year} All rights reserved. RafDeals.com
          </p>
        </div>
      </div>
    </footer>
  );
}