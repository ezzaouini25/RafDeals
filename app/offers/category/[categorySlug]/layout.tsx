import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { getCategoryBySlug, getOffersByCategorySlug } from '@/lib/queries';
import { isThinCategory } from '@/lib/category-rules';
import { pageMetadata, summary } from '@/lib/seo';

interface LayoutProps {
  children: React.ReactNode;
  params: Promise<{ categorySlug: string }>;
}


export async function generateMetadata({ params }: LayoutProps): Promise<Metadata> {
  const { categorySlug } = await params;
  const category = await getCategoryBySlug(categorySlug, 'offers');

  if (!category) {
    return {
      title: 'Category Not Found',
      description: 'The requested category could not be found.',
    };
  }

  const categoryName = category.name;
  const items = await getOffersByCategorySlug(categorySlug); // the page asks the same, so one query

  return pageMetadata({
    title: `${categoryName} Offers From Partner Companies`,
    description: summary(`Current ${categoryName} offers from partner companies, with the main terms and the countries where each one is available. We may earn a commission.`),
    path: `/offers/category/${categorySlug}`,
    index: !isThinCategory(items.length),
  });
}

export default async function OffersCategoryLayout({ children, params }: LayoutProps) {
  const { categorySlug } = await params;
  const category = await getCategoryBySlug(categorySlug, 'offers');

  if (!category) notFound();

  return <>{children}</>;
}

export const revalidate = 3600;