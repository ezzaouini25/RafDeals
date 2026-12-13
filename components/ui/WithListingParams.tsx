'use client';

import { Suspense, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { readListingParams, type ListingParams } from '@/lib/listing';

type Render = (params: ListingParams) => ReactNode;

function FromUrl({ render }: { render: Render }) {
  return <>{render(readListingParams(useSearchParams()))}</>;
}

// Reads ?search, ?category, ?sort and ?page in the browser, so the page itself stays
// cached. The cached HTML holds the default view (the fallback).
export default function WithListingParams({ render }: { render: Render }) {
  return (
    <Suspense fallback={render(readListingParams(new URLSearchParams()))}>
      <FromUrl render={render} />
    </Suspense>
  );
}
