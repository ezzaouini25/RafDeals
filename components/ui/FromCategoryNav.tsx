'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ChevronRight } from 'lucide-react';

// A detail page opened with ?from=category points back to the category. This is read in
// the browser so the page itself can be cached.
function useFromCategory() {
  return useSearchParams().get('from') === 'category';
}

interface CategoryCrumbProps {
  href: string | null;
  name: string | null;
}

function CrumbInner({ href, name }: CategoryCrumbProps) {
  if (!useFromCategory() || !href || !name) return null;
  return (
    <>
      <ChevronRight size={12} className="text-white/30" />
      <Link href={href} className="hover:text-yellow transition-colors">
        {name}
      </Link>
    </>
  );
}

export function CategoryCrumb(props: CategoryCrumbProps) {
  return (
    <Suspense fallback={null}>
      <CrumbInner {...props} />
    </Suspense>
  );
}

interface BackLinkProps {
  listHref: string;
  listLabel: string;
  categoryHref: string | null;
  categoryName: string | null;
}

function BackAnchor({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-white/90 hover:text-yellow transition-colors border border-white/20 hover:border-yellow/40 px-3 py-1.5 bg-white/5 backdrop-blur-sm"
    >
      <ArrowLeft size={13} /> {label}
    </Link>
  );
}

function BackInner({ listHref, listLabel, categoryHref, categoryName }: BackLinkProps) {
  const fromCategory = useFromCategory();
  return (
    <BackAnchor
      href={fromCategory && categoryHref ? categoryHref : listHref}
      label={fromCategory && categoryName ? `Back to ${categoryName}` : listLabel}
    />
  );
}

export function BackLink(props: BackLinkProps) {
  return (
    <Suspense fallback={<BackAnchor href={props.listHref} label={props.listLabel} />}>
      <BackInner {...props} />
    </Suspense>
  );
}
