import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLegalPageBySlug } from '@/lib/queries';
import { LEGAL_PAGES } from '@/lib/legal-pages';
import { pageMetadata, summary } from '@/lib/seo';
import { breadcrumbs, graph, webPage } from '@/lib/structured-data';
import JsonLd from '@/components/JsonLd';

interface LayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

const SITE_NAME = 'RafDeals';

export async function generateMetadata({ params }: LayoutProps): Promise<Metadata> {
  const { slug } = await params;
  const page = await getLegalPageBySlug(slug);
  
  if (!page) {
    return {
      title: 'Page Not Found',
      description: 'The requested legal or policy page could not be found.',
    };
  }

  return pageMetadata({
    title: page.meta_title || page.title,
    description:
      summary(page.meta_description) ||
      LEGAL_PAGES.find((known) => known.slug === slug)?.description ||
      summary(`${page.title} for ${SITE_NAME}.`),
    path: `/legal/${slug}`,
  });
}

export default async function LegalLayout({ children, params }: LayoutProps) {
  const { slug } = await params;
  const page = await getLegalPageBySlug(slug);
  if (!page) notFound();

  return (
    <>
      <JsonLd
        data={graph(
          webPage({ path: `/legal/${slug}`, name: page.title, description: summary(page.meta_description) }),
          breadcrumbs(`/legal/${slug}`, [['Legal', '/legal'], [page.title, `/legal/${slug}`]]),
        )}
      />
      <div className="legal-section-wrapper min-h-[70vh] bg-white" id="legal-section-wrapper">
        {children}
      </div>
    </>
  );
}

// ============================================================
// REVALIDATE - Every hour
// ============================================================
export const revalidate = 3600;