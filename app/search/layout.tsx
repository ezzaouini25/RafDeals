import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'Search Offers, Deals and Guides',
  description: 'Search the offers, deals and articles listed on RafDeals by company, category or keyword, then open a result to read its main terms.',
  path: '/search',
  index: false, // result pages are not for search engines
});

export default function SearchLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="search-section-wrapper min-h-[70vh] bg-white py-8 px-4 sm:px-6 lg:px-8" id="search-section-wrapper">
        <div className="max-w-7xl mx-auto">
          {children}
        </div>
      </div>
    </>
  );
}