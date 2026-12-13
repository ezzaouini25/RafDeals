import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { getDealBySlug } from '@/lib/queries';
import { SITE_NAME, pageMetadata, summary } from '@/lib/seo';
import { breadcrumbs, graph, isoDate, webPage } from '@/lib/structured-data';
import JsonLd from '@/components/JsonLd';
import { categoryLinkSlug } from '@/lib/listing';
import type { Deal } from '@/types';

interface LayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: LayoutProps): Promise<Metadata> {
  const { slug } = await params;
  const deal = await getDealBySlug(slug);

  if (!deal) {
    return {
      title: 'Deal Not Found',
      description: 'The requested deal could not be found.',
    };
  }

  return pageMetadata({
    title: deal.meta_title || deal.title,
    description:
      summary(deal.meta_description || deal.description || deal.content) ||
      summary(`${deal.title}: what the deal is, its main terms and where it is available. We may earn a commission if you use our link.`),
    path: `/deals/${deal.slug}`,
    image: deal.cover_image,
  });
}

// ============================================================
// JSON-LD STRUCTURED DATA
// ============================================================
function DealJsonLd({ deal }: { deal: Deal }) {
  const path = `/deals/${deal.slug}`;
  const categoryName = deal.category?.name || null;
  const categorySlug = categoryLinkSlug(deal.category, 'deals');
  const trail: [string, string][] = [['Deals', '/deals']];
  if (categoryName && categorySlug) trail.push([categoryName, `/deals/category/${categorySlug}`]);
  trail.push([deal.title, path]);

  return (
    <JsonLd
      data={graph(
        webPage({
          path,
          name: deal.meta_title || deal.title,
          description: summary(deal.meta_description || deal.description || deal.content),
          image: deal.cover_image,
          extra: {
            ...(categoryName && { about: { '@type': 'Thing', name: categoryName } }),
            datePublished: isoDate(deal.created_at),
            dateModified: isoDate(deal.updated_at || deal.created_at),
            author: deal.author_name
              ? { '@type': 'Person', name: deal.author_name }
              : { '@type': 'Organization', name: SITE_NAME },
          },
        }),
        breadcrumbs(path, trail),
      )}
    />
  );
}

// ============================================================
// LAYOUT COMPONENT
// ============================================================
export default async function DealDetailLayout({ children, params }: LayoutProps) {
  const { slug } = await params;
  const deal = await getDealBySlug(slug);

  if (!deal) notFound();

  return (
    <>
      <DealJsonLd deal={deal} />
      {children}
    </>
  );
}
