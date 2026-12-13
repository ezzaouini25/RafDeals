import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { getCategoryBySlug, getDealsByCategorySlug } from '@/lib/queries';
import { isThinCategory } from '@/lib/category-rules';
import { pageMetadata, summary } from '@/lib/seo';

interface LayoutProps {
  children: React.ReactNode;
  params: Promise<{ categorySlug: string }>;
}


export async function generateMetadata({ params }: LayoutProps): Promise<Metadata> {
  const { categorySlug } = await params;
  const category = await getCategoryBySlug(categorySlug, 'deals');

  if (!category) {
    return {
      title: 'Category Not Found',
      description: 'The requested category could not be found.',
    };
  }

  const categoryName = category.name;
  const items = await getDealsByCategorySlug(categorySlug); // the page asks the same, so one query

  return pageMetadata({
    title: `${categoryName} Deals and Partner Discounts`,
    description: summary(`Current ${categoryName} deals and discounts from partner brands. Open a deal to see its main condition and availability. We may earn a commission.`),
    path: `/deals/category/${categorySlug}`,
    index: !isThinCategory(items.length),
  });
}

// ============================================================
// LAYOUT COMPONENT
// ============================================================
export default async function OffersCategoryLayout({ children, params }: LayoutProps) {
  const { categorySlug } = await params;
  const category = await getCategoryBySlug(categorySlug, 'deals');

  if (!category) notFound();

  return <>{children}</>;
}

// ============================================================
// REVALIDATE
// ============================================================
export const revalidate = 3600;