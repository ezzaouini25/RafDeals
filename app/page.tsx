import Hero from '@/components/sections/Hero';
import FeaturedOffers from '@/components/sections/FeaturedOffers';
import FeaturedDeals from '@/components/sections/FeaturedDeals';
import HowItWorks from '@/components/sections/HowItWorks';
import AboutUs from '@/components/sections/AboutUs';
import LatestBlog from '@/components/sections/LatestBlog';
import StatsSection from '@/components/sections/StatsSection';
import Testimonials from '@/components/sections/Testimonials';
import FAQSection from '@/components/sections/FAQSection';
import CTABanner from '@/components/sections/CTABanner';
import {
  getLatestArticles,
  getFeaturedOffers,
  getFeaturedDeals,
  getCategories,
  getApprovedTestimonials,
} from '@/lib/queries';
import { pageMetadata } from '@/lib/seo';
import { toBlogSlide } from '@/lib/listing';
import { breadcrumbs, graph, itemList, organization, webPage, website } from '@/lib/structured-data';
import JsonLd from '@/components/JsonLd';
import { SponsorAd, DisplayAd } from '@/components/ui/ServerAds';

export const revalidate = 3600;

const DEFAULT_TITLE = 'Online Offers and Deals With the Terms Stated | RafDeals';
const DEFAULT_DESCRIPTION =
  'RafDeals lists offers and deals from partner companies, with the main terms stated and an end date where there is one. We may earn a commission.';

export const metadata = pageMetadata({ title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, path: '' });

export default async function HomePage() {
  const [latestArticles, testimonials, allCategories, featuredOffers, featuredDeals] = await Promise.all([
    getLatestArticles(9), // 3 slides × 3 cards
    getApprovedTestimonials(),
    getCategories(),
    getFeaturedOffers(6), // the same calls as the two sections below, so one query each
    getFeaturedDeals(6),
  ]);

  const structuredData = graph(
    website(DEFAULT_DESCRIPTION),
    organization,
    webPage({ path: '', name: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, image: null }),
    breadcrumbs('', []),
    featuredOffers.length > 0 && itemList('Featured offers', '/offers', featuredOffers),
    featuredDeals.length > 0 && itemList('Featured deals', '/deals', featuredDeals),
    latestArticles.length > 0 && itemList('Latest articles', '/blog', latestArticles),
  );
  const blogCards = latestArticles.map(toBlogSlide);
  // For the payout-type list of the testimonial form
  const categories = allCategories.map(({ id, name, slug, type }) => ({ id, name, slug, type }));

  return (
    <>
      <JsonLd data={structuredData} />
      <Hero />
      <FeaturedOffers />
      <FeaturedDeals />
      <HowItWorks />
      <LatestBlog articles={blogCards} />
      <SponsorAd placement="home" />
      <StatsSection />
      <AboutUs />
      <DisplayAd placement="home" />
      <Testimonials testimonials={testimonials} categories={categories} />
      <FAQSection />
      <CTABanner />
    </>
  );
}