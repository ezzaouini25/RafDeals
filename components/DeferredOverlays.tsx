'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { isAdminPath } from '@/lib/consent';

// The popup ad and the cookie banner only exist in the browser, so their code is
// fetched after the page and is not part of the first bundle.
const PopupAd = dynamic(() => import('@/components/ui/PopupAd'), { ssr: false });
const CookieConsent = dynamic(() => import('@/components/ui/CookieConsent'), { ssr: false });

export default function DeferredOverlays() {
  const pathname = usePathname();
  return (
    <>
      {!isAdminPath(pathname) && <PopupAd />}
      {!isAdminPath(pathname) && <CookieConsent />}
    </>
  );
}
