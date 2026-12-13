import { getAllOffers, getCategories } from '@/lib/queries';
import { pageMetadata } from '@/lib/seo';
import OffersList from './OffersList';
import { toOfferCard, filterListing, readListingParams } from '@/lib/listing';
import { listPage } from '@/lib/structured-data';
import JsonLd from '@/components/JsonLd';
import { SponsorAd } from '@/components/ui/ServerAds';

export const revalidate = 60;

export const metadata = pageMetadata({
  title: 'Online Offers and Sign-Up Bonuses From Partners',
  description: 'Browse current offers from partner companies: sign-up bonuses, cashback and welcome offers, with the main terms and where they are available.',
  path: '/offers',
});

export default async function OffersPage() {
  const [offers, categories] = await Promise.all([
    getAllOffers(),
    getCategories('offers'), // تأكد أن هذا يرجع مصفوفة
  ]);
  const cards = offers.map(toOfferCard);
  // What the page lists before anyone filters it
  const shown = filterListing(cards, readListingParams(new URLSearchParams())).visible;
  const structuredData = listPage('/offers', 'Offers', String(metadata.openGraph?.title), String(metadata.description), shown);

  return (
    <>
      <JsonLd data={structuredData} />
      <OffersList topAd={<SponsorAd placement="offers" />} initialOffers={cards} categories={categories} />
    </>
  );
}