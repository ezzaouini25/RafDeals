import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { getOfferBySlug } from '@/lib/queries';
import { SITE_NAME, pageMetadata, summary } from '@/lib/seo';
import { breadcrumbs, graph, isoDate, webPage } from '@/lib/structured-data';
import JsonLd from '@/components/JsonLd';
import { categoryLinkSlug } from '@/lib/listing';
import type { Offer } from '@/types';

interface LayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: LayoutProps): Promise<Metadata> {
  const { slug } = await params;
  const offer = await getOfferBySlug(slug);

  if (!offer) {
    return {
      title: 'Offer Not Found',
      description: 'The requested offer could not be found.',
    };
  }

  return pageMetadata({
    title: offer.meta_title || offer.title,
    description:
      summary(offer.meta_description || offer.description || offer.content) ||
      summary(`${offer.title}: what the offer is, its main terms and where it is available. We may earn a commission if you use our link.`),
    path: `/offers/${offer.slug}`,
    image: offer.cover_image,
  });
}

// ============================================================
// JSON-LD STRUCTURED DATA
// ============================================================
function OfferJsonLd({ offer }: { offer: Offer }) {
  const path = `/offers/${offer.slug}`;
  const categoryName = offer.category?.name || null;
  const categorySlug = categoryLinkSlug(offer.category, 'offers');
  const trail: [string, string][] = [['Offers', '/offers']];
  if (categoryName && categorySlug) trail.push([categoryName, `/offers/category/${categorySlug}`]);
  trail.push([offer.title, path]);

  return (
    <JsonLd
      data={graph(
        webPage({
          path,
          name: offer.meta_title || offer.title,
          description: summary(offer.meta_description || offer.description || offer.content),
          image: offer.cover_image,
          extra: {
            ...(categoryName && { about: { '@type': 'Thing', name: categoryName } }),
            datePublished: isoDate(offer.created_at),
            dateModified: isoDate(offer.updated_at || offer.created_at),
            author: offer.author_name
              ? { '@type': 'Person', name: offer.author_name }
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
export default async function OfferDetailLayout({ children, params }: LayoutProps) {
  const { slug } = await params;
  const offer = await getOfferBySlug(slug);

  if (!offer) notFound();

  return (
    <>
      <OfferJsonLd offer={offer} />
      {children}
    </>
  );
}
