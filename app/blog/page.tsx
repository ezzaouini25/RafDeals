import { getAllArticles, getCategories } from '@/lib/queries';
import { pageMetadata } from '@/lib/seo';
import { toArticleCard, filterListing, readListingParams } from '@/lib/listing';
import { listPage } from '@/lib/structured-data';
import JsonLd from '@/components/JsonLd';
import BlogListing from './BlogListing';
import { DisplayAd, SponsorAd } from '@/components/ui/ServerAds';

export const revalidate = 60;

export const metadata = pageMetadata({
  title: 'Guides and Articles About Offers and Saving',
  description: 'Articles about online offers, deals, cashback and saving money: how they work, what to check in the terms and what to watch out for.',
  path: '/blog',
});

// Search, category, sort and page are read from the query string in the browser
// (see BlogListing), so this page is cached.
export default async function BlogPage() {
  const [articles, categories] = await Promise.all([
    getAllArticles(),
    getCategories('articles'),
  ]);
  const cards = articles.map(toArticleCard);
  // What the page lists before anyone filters it
  const shown = filterListing(cards, readListingParams(new URLSearchParams())).visible;
  const structuredData = listPage('/blog', 'Blog', String(metadata.openGraph?.title), String(metadata.description), shown);

  return (
    <>
      <JsonLd data={structuredData} />
      <BlogListing
        topAd={<SponsorAd placement="blog" />}
        gridAd={<DisplayAd placement="in_content_middle" />}
        articles={cards}
        categories={categories}
      />
    </>
  );
}
