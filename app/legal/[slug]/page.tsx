import { notFound } from 'next/navigation';
import Link from 'next/link';
import { createElement } from 'react';
import { ChevronRight, Shield, FileText, Scale, Lock, AlertCircle, ArrowLeft } from 'lucide-react';
import { getLegalPageBySlug, getAllLegalPageSlugs } from '@/lib/queries';
import { formatDate } from '@/lib/utils';
import { prepareLegalHtml } from '@/lib/legal-html';
import { VERIFIED_MEANING } from '@/lib/legal-pages';
import ScrollToTop from './ScrollToTop';

export const revalidate = 86400;

interface PageProps {
  params: Promise<{ slug: string }>;
}

// Tolerant on purpose: without a database at build time, nothing is prebuilt and each
// page is rendered on its first request instead.
export async function generateStaticParams() {
  try {
    const rows = await getAllLegalPageSlugs();
    return rows.map((p) => ({ slug: p.slug }));
  } catch (error) {
    console.warn('generateStaticParams /legal/[slug] skipped:', (error as { code?: string }).code ?? 'query failed');
    return [];
  }
}

const getLegalIcon = (slug: string) => {
  const icons: Record<string, any> = {
    'privacy-policy': Lock,
    'terms-of-service': FileText,
    'disclaimer': AlertCircle,
    'cookie-policy': Shield,
  };
  return icons[slug] || Scale;
};

const getLegalLabel = (slug: string): string => {
  return slug.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
};

export default async function LegalPage({ params }: PageProps) {
  const { slug } = await params;
  const page = await getLegalPageBySlug(slug);
  if (!page) notFound();

  const allPages = await getAllLegalPageSlugs();
  const icon = getLegalIcon(slug);
  const { html, headings } = prepareLegalHtml(page.content, page.title);
  // No stored date, no "Last updated" line
  const updated = new Date(page.updated_at || NaN);
  // Added under the stored About text, unless that text already says it
  const explainVerified = slug === 'about-rafdeals' && !/we do not guarantee the result/i.test(page.content);

  return (
    <div className="legal-page bg-white selection:bg-yellow/30 selection:text-navy">
      {/* BREADCRUMB */}
      <div className="legal-no-print bg-light-gray border-b border-border-gray py-3.5 sm:py-4">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-2 text-sm text-gray-text font-medium">
            <Link href="/" className="hover:text-navy transition-colors">Home</Link>
            <ChevronRight size={14} className="text-gray-text/40" />
            <Link href="/legal" className="hover:text-navy transition-colors">Legal</Link>
            <ChevronRight size={14} className="text-gray-text/40" />
            <span className="text-navy font-bold line-clamp-1 max-w-[180px] sm:max-w-xs">{page.title}</span>
          </div>
        </div>
      </div>

      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-12">

        {/* A plain list on phones, a side menu that stays in view on large screens */}
        <aside className="legal-no-print mb-8 lg:mb-0">
          <div className="lg:sticky lg:top-24">
            <Link href="/" className="inline-flex items-center gap-2 min-h-11 text-sm font-medium text-gray-text hover:text-navy transition-colors lg:hidden">
              <ArrowLeft size={16} />
              Back to Home
            </Link>

            <div className="lg:border lg:border-border-gray lg:shadow-sm">
              <h2 className="flex items-center gap-2.5 py-2 lg:px-4 lg:py-3 lg:bg-light-gray/50 lg:border-b lg:border-border-gray/60 font-extrabold text-navy text-sm uppercase tracking-wider">
                <Scale size={18} className="text-yellow shrink-0" />
                <span>Legal Information</span>
              </h2>
              <nav aria-label="Legal pages" className="lg:p-2 lg:space-y-1">
                {allPages.map((p) => {
                  const isActive = p.slug === slug;
                  const ItemIcon = getLegalIcon(p.slug);
                  return (
                    <Link
                      key={p.slug}
                      href={`/legal/${p.slug}`}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex items-center gap-3 min-h-11 px-3 py-2.5 text-sm border-b border-border-gray/60 lg:border-b-0 transition-colors ${
                        isActive
                          ? 'bg-navy text-white font-semibold'
                          : 'text-gray-text font-medium hover:bg-light-gray hover:text-navy'
                      }`}
                    >
                      <ItemIcon size={16} className={`shrink-0 ${isActive ? 'text-yellow' : 'text-gray-text/60'}`} />
                      <span className="leading-snug">{getLegalLabel(p.slug)}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>
          </div>
        </aside>

        {/* The readable column */}
        <div className="min-w-0">
          <div className="legal-column">
            <header className="flex items-start gap-4 pb-6 border-b border-border-gray">
              <div className="hidden sm:flex w-12 h-12 bg-yellow/20 text-navy items-center justify-center border border-yellow/30 shrink-0">
                {createElement(icon, { size: 24 })}
              </div>
              <div className="min-w-0">
                <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-navy tracking-tight leading-tight break-words">
                  {page.title}
                </h1>
                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm sm:text-base text-navy">
                  {!Number.isNaN(updated.getTime()) && (
                    <span className="font-semibold">
                      Last updated:{' '}
                      <time dateTime={updated.toISOString().slice(0, 10)}>{formatDate(page.updated_at)}</time>
                    </span>
                  )}
                  <span className="text-emerald-700 font-semibold flex items-center gap-1.5 text-sm">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-700" />
                    Current Version
                  </span>
                </p>
              </div>
            </header>

            {headings.length > 1 && (
              <nav aria-label="On this page" className="legal-no-print mt-6 border border-border-gray bg-light-gray/60 p-4 sm:p-5">
                <p className="text-sm font-extrabold uppercase tracking-wider text-navy mb-2">On this page</p>
                <ul>
                  {headings.map((h) => (
                    <li key={h.id} className={h.level === 3 ? 'pl-4' : undefined}>
                      <a href={`#${h.id}`} className="block py-1.5 text-sm sm:text-base leading-snug text-navy underline underline-offset-4 decoration-navy/30 hover:decoration-navy break-words">
                        {h.text}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}

            <div className="legal-doc mt-8" dangerouslySetInnerHTML={{ __html: html }} />

            {explainVerified && (
              <div className="legal-doc mt-8">
                <h2 id="what-verified-means">What &quot;Verified&quot; means</h2>
                <p>{VERIFIED_MEANING}</p>
              </div>
            )}

            <div className="legal-no-print mt-12 text-center pt-8 border-t border-border-gray/60">
              <ScrollToTop />
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
