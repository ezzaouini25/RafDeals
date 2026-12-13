import { getAllDeals, getCategories } from '@/lib/queries';
import { pageMetadata } from '@/lib/seo';
import DealsList from './DealsList';
import { toOfferCard, filterListing, readListingParams } from '@/lib/listing';
import { listPage } from '@/lib/structured-data';
import JsonLd from '@/components/JsonLd';
import { SponsorAd } from '@/components/ui/ServerAds';

export const revalidate = 60;

export const metadata = pageMetadata({
  title: 'Current Deals and Discounts From Partner Brands',
  description: 'Browse current deals and discounts from partner brands. Open a deal to read its main terms and where it is available. We may earn a commission.',
  path: '/deals',
});

export default async function DealsPage() {
  const [deals, categories] = await Promise.all([
    getAllDeals(),
    getCategories('deals'),
  ]);
  const cards = deals.map(toOfferCard);
  // What the page lists before anyone filters it
  const shown = filterListing(cards, readListingParams(new URLSearchParams())).visible;
  const structuredData = listPage('/deals', 'Deals', String(metadata.openGraph?.title), String(metadata.description), shown);

  return (
    <>
      <JsonLd data={structuredData} />
      <DealsList topAd={<SponsorAd placement="offers" />} initialDeals={cards} categories={categories} />
    </>
  );
}