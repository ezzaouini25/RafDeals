'use client';

import { Fragment, type ReactNode } from 'react';
import Link from 'next/link';
import Image from '@/components/ui/SiteImage';
import { ChevronRight, Tag, ArrowRight } from 'lucide-react';
import DealCard from '@/components/ui/DealCard';
import CategoryFilterBar from '@/components/ui/CategoryFilterBar';
import WithListingParams from '@/components/ui/WithListingParams';
import { filterListing, type OfferCardData, type ListingParams } from '@/lib/listing';

interface ViewProps {
  topAd: ReactNode;
  gridAd: ReactNode;
  categorySlug: string;
  category: { name: string };
  deals: OfferCardData[];
}

function View({ topAd, gridAd, categorySlug, category, deals, params }: ViewProps & { params: ListingParams }) {
  const { search, sort, page } = params;
  const latestDeal = deals.length > 0 ? deals[0] : null;
  const {
    total: totalDeals,
    totalPages,
    visible: paginatedDeals,
  } = filterListing(deals, { ...params, category: 'all' });

  const sortOptions = [
    { value: 'newest', label: 'Newest First' },
    { value: 'oldest', label: 'Oldest First' },
    { value: 'popular', label: 'Most Popular' },
    { value: 'price-high', label: 'Price: High to Low' },
    { value: 'price-low', label: 'Price: Low to High' },
  ];

  const buildUrl = (newParams: Record<string, string>) => {
    const url = new URLSearchParams();
    if (search) url.set('search', search);
    if (sort !== 'newest') url.set('sort', sort);
    if (page > 1) url.set('page', String(page));

    Object.entries(newParams).forEach(([key, value]) => {
      if (value) {
        url.set(key, value);
      } else {
        url.delete(key);
      }
    });

    const queryString = url.toString();
    return queryString
      ? `/deals/category/${categorySlug}?${queryString}`
      : `/deals/category/${categorySlug}`;
  };

  return (
    <div className="bg-white min-h-screen">

      {/* HERO */}
      <div className="relative min-h-[280px] sm:min-h-[340px] flex items-center overflow-hidden pt-16 sm:pt-20">
        {latestDeal?.cover_image ? (
          <div className="absolute inset-0 z-0">
            <Image
              src={latestDeal.cover_image}
              alt={`${category.name} deals`}
              fill
              priority
              className="object-cover"
              sizes="100vw"
            />
          </div>
        ) : (
          <div className="absolute inset-0 z-0 bg-navy" />
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-navy via-navy/70 to-navy/30 z-10 pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-r from-navy/60 via-transparent to-navy/40 z-10 pointer-events-none" />

        <div className="relative z-20 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <Link
                href="/deals"
                className="text-white/50 hover:text-yellow text-sm transition-colors flex items-center gap-1"
              >
                Deals
              </Link>
              <ChevronRight size={14} className="text-white/30" />
              <span className="text-yellow text-sm font-semibold">{category.name}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-white tracking-tight leading-tight">
              {category.name}
            </h1>
            <p className="text-white/80 text-sm sm:text-base mt-2 max-w-xl">
              Browse and compare {category.name.toLowerCase()} deals and discounts.
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-4">
              <Link
                href="#deals-grid"
                className="inline-flex min-h-11 items-center gap-2 px-5 py-2 bg-yellow text-navy font-bold text-sm border border-yellow hover:bg-yellow-hover transition-colors"
              >
                Browse Deals
                <ArrowRight size={14} />
              </Link>
              <Link
                href="/blog"
                className="inline-flex min-h-11 items-center gap-2 px-5 py-2 border border-white/30 text-white font-bold text-sm hover:bg-white/10 transition-colors"
              >
                Read Guides
              </Link>
            </div>
            <p className="text-white/50 text-sm mt-4">
              {totalDeals} {totalDeals === 1 ? 'deal' : 'deals'} in this category
            </p>
          </div>
        </div>
      </div>

      {/* FILTER BAR */}
      <CategoryFilterBar
        key={`${search}|${sort}`}
        section="deals"
        categorySlug={categorySlug}
        categoryName={category.name}
        search={search}
        sort={sort}
        totalOffers={totalDeals}
        paginatedCount={paginatedDeals.length}
        sortOptions={sortOptions}
      />

      {/* AD */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {topAd}
      </div>

      {/* GRID */}
      <div id="deals-grid" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
        {paginatedDeals.length === 0 ? (
          <div className="bg-light-gray/40 border border-border-gray p-12 text-center">
            <div className="max-w-md mx-auto">
              <Tag size={48} className="mx-auto text-gray-text/20 mb-4" />
              <h3 className="text-xl font-bold text-navy">No deals found</h3>
              <p className="text-gray-text text-sm mt-2">
                No deals available in the &quot;{category.name}&quot; category
              </p>
              <Link
                href="/deals"
                className="inline-block mt-4 px-6 py-2.5 bg-yellow text-navy font-bold text-sm border border-yellow hover:bg-yellow-hover transition-colors"
              >
                Browse all deals
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {paginatedDeals.map((deal, index) => (
                <Fragment key={deal.id}>
                  <DealCard deal={deal} />
                  {index === 2 && (
                    <div className="col-span-full my-4">
                      {gridAd}
                    </div>
                  )}
                </Fragment>
              ))}
            </div>

            {/* PAGINATION */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-10">
                <Link
                  href={buildUrl({ page: String(Math.max(1, page - 1)) })}
                  className={`min-h-11 px-4 py-2 border border-border-gray text-sm font-medium text-navy hover:bg-light-gray transition-colors ${
                    page <= 1 ? 'opacity-40 pointer-events-none' : ''
                  }`}
                >
                  Previous
                </Link>

                {[...Array(Math.min(totalPages, 5))].map((_, i) => {
                  let pageNum = i + 1;
                  if (totalPages > 5 && page > 3) {
                    pageNum = page - 2 + i;
                    if (pageNum > totalPages) return null;
                  }
                  if (pageNum > totalPages) return null;

                  return (
                    <Link
                      key={pageNum}
                      href={buildUrl({ page: String(pageNum) })}
                      className={`w-11 h-11 flex items-center justify-center border border-border-gray text-sm font-medium transition-colors ${
                        pageNum === page
                          ? 'bg-navy text-white border-navy'
                          : 'text-navy hover:bg-light-gray'
                      }`}
                    >
                      {pageNum}
                    </Link>
                  );
                })}

                {totalPages > 5 && page < totalPages - 2 && (
                  <span className="text-gray-text px-2">...</span>
                )}

                <Link
                  href={buildUrl({ page: String(Math.min(totalPages, page + 1)) })}
                  className={`min-h-11 px-4 py-2 border border-border-gray text-sm font-medium text-navy hover:bg-light-gray transition-colors ${
                    page >= totalPages ? 'opacity-40 pointer-events-none' : ''
                  }`}
                >
                  Next
                </Link>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function DealsCategoryView(props: ViewProps) {
  return <WithListingParams render={(params) => <View {...props} params={params} />} />;
}
