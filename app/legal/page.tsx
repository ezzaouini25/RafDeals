import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { LEGAL_PAGES } from '@/lib/legal-pages';
import { pageMetadata } from '@/lib/seo';
import { breadcrumbs, graph, webPage } from '@/lib/structured-data';
import JsonLd from '@/components/JsonLd';

export const revalidate = 3600;

export const metadata = pageMetadata({
  title: 'Legal Information, Privacy and Site Policies',
  description: 'All RafDeals legal pages in one place: About, Affiliate Disclosure, Privacy Policy, Cookie Policy, Terms of Service and the financial disclaimer.',
  path: '/legal',
});

export default function LegalIndexPage() {
  return (
    <div className="bg-white min-h-[70vh]">
      <JsonLd
        data={graph(
          webPage({ path: '/legal', name: 'Legal Information', type: 'CollectionPage' }),
          breadcrumbs('/legal', [['Legal', '/legal']]),
        )}
      />
      <div className="bg-light-gray border-b border-border-gray py-3.5 sm:py-4">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center gap-2 text-sm text-gray-text font-medium">
          <Link href="/" className="hover:text-navy transition-colors">Home</Link>
          <ChevronRight size={14} className="text-gray-text/40" />
          <span className="text-navy font-bold">Legal</span>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-navy tracking-tight">Legal Information</h1>
        <ul className="mt-6 border-t border-border-gray">
          {LEGAL_PAGES.map((page) => (
            <li key={page.slug} className="border-b border-border-gray py-4">
              <Link href={`/legal/${page.slug}`} className="text-lg font-bold text-navy underline underline-offset-4">
                {page.title}
              </Link>
              <p className="mt-1 text-base text-gray-text">{page.summary}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
