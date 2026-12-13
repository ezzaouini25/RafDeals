import { notFound } from 'next/navigation';
import { getCategoryBySlug, getArticlesByCategorySlug, getCategories } from '@/lib/queries';
import { toArticleCard } from '@/lib/listing';
import BlogCategoryView from './BlogCategoryView';
import { DisplayAd, SponsorAd } from '@/components/ui/ServerAds';

export const revalidate = 60;

interface CategoryPageProps {
  params: Promise<{ categorySlug: string }>;
}

// Tolerant on purpose: without a database at build time, nothing is prebuilt and each
// page is rendered on its first request instead.
export async function generateStaticParams() {
  try {
    const rows = await getCategories('articles');
    return rows.map((cat) => ({ categorySlug: cat.slug }));
  } catch (error) {
    console.warn('generateStaticParams /blog/category/[categorySlug] skipped:', (error as { code?: string }).code ?? 'query failed');
    return [];
  }
}

export default async function BlogCategoryPage({ params }: CategoryPageProps) {
  const { categorySlug } = await params;

  const category = await getCategoryBySlug(categorySlug, 'articles');
  if (!category) notFound();

  const articles = await getArticlesByCategorySlug(categorySlug);

  return (
    <BlogCategoryView
      topAd={<SponsorAd placement="blog" />}
      gridAd={<DisplayAd placement="in_content_middle" />}
      categorySlug={categorySlug}
      category={{ name: category.name }}
      articles={articles.map(toArticleCard)}
    />
  );
}
