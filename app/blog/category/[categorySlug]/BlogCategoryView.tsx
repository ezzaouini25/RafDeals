'use client';

import { Fragment, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronRight, Tag } from 'lucide-react';
import BlogCard from '@/components/ui/BlogCard';
import CategoryFilterBar from '@/components/ui/CategoryFilterBar';
import WithListingParams from '@/components/ui/WithListingParams';
import { filterListing, type ArticleCardData, type ListingParams } from '@/lib/listing';

interface ViewProps {
  topAd: ReactNode;
  gridAd: ReactNode;
  categorySlug: string;
  category: { name: string };
  articles: ArticleCardData[];
}

function View({ topAd, gridAd, categorySlug, category, articles, params }: ViewProps & { params: ListingParams }) {
  const { search, sort, page } = params;
  const {
    total: totalArticles,
    totalPages,
    visible: paginatedArticles,
  } = filterListing(articles, { ...params, category: 'all' });

  const sortOptions = [
    { value: 'newest', label: 'Newest First' },
    { value: 'oldest', label: 'Oldest First' },
    { value: 'popular', label: 'Most Popular' },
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
    return queryString ? `/blog/category/${categorySlug}?${queryString}` : `/blog/category/${categorySlug}`;
  };

  return (
    <div className="bg-white min-h-screen">

      <div className="bg-navy pt-24 pb-10 border-b border-border-gray/20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <Link href="/blog" className="text-white/50 hover:text-yellow text-sm transition-colors flex items-center gap-1">
              Blog
            </Link>
            <ChevronRight size={14} className="text-white/30" />
            <span className="text-yellow text-sm font-semibold">{category.name}</span>
          </div>
          <div className="flex items-center gap-3 mt-2">
            <div className="w-10 h-10 bg-yellow/20 text-yellow flex items-center justify-center border border-yellow/30">
              <Tag size={20} />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                {category.name}
              </h1>
            </div>
          </div>
          <p className="text-white/50 text-sm mt-3">
            {totalArticles} {totalArticles === 1 ? 'article' : 'articles'} in this category
          </p>
        </div>
      </div>

      <CategoryFilterBar
        key={`${search}|${sort}`}
        section="blog"
        categorySlug={categorySlug}
        categoryName={category.name}
        search={search}
        sort={sort}
        totalOffers={totalArticles}
        paginatedCount={paginatedArticles.length}
        sortOptions={sortOptions}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-16">

        {paginatedArticles.length === 0 ? (
          <div className="bg-light-gray/40 border border-border-gray p-12 text-center">
            <div className="max-w-md mx-auto">
              <Tag size={48} className="mx-auto text-gray-text/20 mb-4" />
              <h3 className="text-xl font-bold text-navy">No articles found</h3>
              <p className="text-gray-text text-sm mt-2">
                No articles available in the &quot;{category.name}&quot; category
              </p>
              <Link
                href="/blog"
                className="inline-block mt-4 px-6 py-2.5 bg-yellow text-navy font-bold text-sm border border-yellow hover:bg-yellow-hover transition-colors"
              >
                Browse all articles
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-6">
              {topAd}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {paginatedArticles.map((article, index) => (
                <Fragment key={article.id}>
                  <BlogCard article={article} />
                  {index === 2 && (
                    <div className="col-span-full my-4">
                      {gridAd}
                    </div>
                  )}
                </Fragment>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-10">
                <Link
                  href={buildUrl({ page: String(Math.max(1, page - 1)) })}
                  className={`px-4 py-2 border border-border-gray text-sm font-medium text-navy hover:bg-light-gray transition-colors ${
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
                      className={`w-10 h-10 flex items-center justify-center border border-border-gray text-sm font-medium transition-colors ${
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
                  className={`px-4 py-2 border border-border-gray text-sm font-medium text-navy hover:bg-light-gray transition-colors ${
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

export default function BlogCategoryView(props: ViewProps) {
  return <WithListingParams render={(params) => <View {...props} params={params} />} />;
}
