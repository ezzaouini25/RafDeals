import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { getCategoryBySlug, getArticlesByCategorySlug } from '@/lib/queries';
import { isThinCategory } from '@/lib/category-rules';
import { pageMetadata, summary } from '@/lib/seo';

interface LayoutProps {
  children: React.ReactNode;
  params: Promise<{ categorySlug: string }>;
}


export async function generateMetadata({ params }: LayoutProps): Promise<Metadata> {
  const { categorySlug } = await params;
  const category = await getCategoryBySlug(categorySlug, 'articles');

  if (!category) {
    return {
      title: 'Category Not Found',
      description: 'The requested category could not be found.',
    };
  }

  const categoryName = category.name;
  const items = await getArticlesByCategorySlug(categorySlug); // the page asks the same, so one query

  return pageMetadata({
    title: `${categoryName} Guides, Tips and Articles`,
    description: summary(`Articles about ${categoryName}: how these offers and services work, what to check in the terms and what to watch out for before you sign up.`),
    path: `/blog/category/${categorySlug}`,
    index: !isThinCategory(items.length),
  });
}

// ============================================================
// LAYOUT COMPONENT
// ============================================================
export default async function BlogCategoryLayout({ children, params }: LayoutProps) {
  const { categorySlug } = await params;
  const category = await getCategoryBySlug(categorySlug, 'articles');

  if (!category) notFound();

  return <>{children}</>;
}

// ============================================================
// REVALIDATE
// ============================================================
export const revalidate = 3600;