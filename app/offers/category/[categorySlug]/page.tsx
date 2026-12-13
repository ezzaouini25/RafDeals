import { notFound } from 'next/navigation';
import { getCategoryBySlug, getOffersByCategorySlug, getCategories } from '@/lib/queries';
import { toOfferCard } from '@/lib/listing';
import OffersCategoryView from './OffersCategoryView';
import { DisplayAd, SponsorAd } from '@/components/ui/ServerAds';

export const revalidate = 60;

interface CategoryPageProps {
  params: Promise<{ categorySlug: string }>;
}

// Tolerant on purpose: without a database at build time, nothing is prebuilt and each
// page is rendered on its first request instead.
export async function generateStaticParams() {
  try {
    const rows = await getCategories('offers');
    return rows.map((cat) => ({ categorySlug: cat.slug }));
  } catch (error) {
    console.warn('generateStaticParams /offers/category/[categorySlug] skipped:', (error as { code?: string }).code ?? 'query failed');
    return [];
  }
}

export default async function OffersCategoryPage({ params }: CategoryPageProps) {
  const { categorySlug } = await params;

  const category = await getCategoryBySlug(categorySlug, 'offers');
  if (!category) notFound();

  const offers = await getOffersByCategorySlug(categorySlug);

  return (
    <OffersCategoryView
      topAd={<SponsorAd placement="offers" />}
      gridAd={<DisplayAd placement="in_content_middle" />}
      categorySlug={categorySlug}
      category={{ name: category.name }}
      offers={offers.map(toOfferCard)}
    />
  );
}
