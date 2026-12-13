'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
import { PHONE_QUERY, PHONE_STAY_MS, markShown, pastFirstPage, scrolledHalf, shownThisSession } from '@/lib/popup-rules';
import { adNeedsConsent } from '@/lib/consent';
import { useConsent } from '@/lib/use-consent';

interface Sponsor {
  id: number;
  name: string;
  size: string;
  code: string;
  is_active: boolean;
  is_boosted: boolean;
  impressions: number;
  clicks: number;
}

// ============================================================
// COOKIE HELPERS (localStorage)
// ============================================================

const getCookie = (key: string): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(key);
};

const setCookie = (key: string, value: string): void => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(key, value);
};

// ============================================================
// PopupAd COMPONENT
// ============================================================

export default function PopupAd() {
  const [loaded, setSponsor] = useState<Sponsor | null>(null);
  const consented = useConsent() === 'accepted';
  const sponsor = loaded && (consented || !adNeedsConsent(loaded.code)) ? loaded : null;
  const [loading, setLoading] = useState(true);
  const [isVisible, setIsVisible] = useState(false);
  const [isClosed, setIsClosed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const isMounted = useRef(true);
  const hasTrackedImpression = useRef(false);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const pathname = usePathname();

  // ============================================================
  // FETCH POPUP SPONSOR
  // ============================================================

  useEffect(() => {
    isMounted.current = true;

    const fetchPopupSponsor = async () => {
      try {
        console.log('🔍 Fetching popup sponsor...');
        
        // ✅ Removed `&_=${Date.now()}` cache-buster and `cache: 'no-store'`
        // so the browser/Vercel CDN can reuse the `revalidate = 600` cached response.
        const res = await fetch('/api/public/sponsor?placement=popup');
        
        console.log('📡 Response status:', res.status);
        
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        
        const data = await res.json();
        console.log('📦 Data received:', data);
        
        if (isMounted.current && data.sponsor) {
          console.log('✅ Sponsor found:', data.sponsor.name, 'Size:', data.sponsor.size, 'Active:', data.sponsor.is_active);
          
          if (data.sponsor.is_active === 1 && data.sponsor.size === 'popup') {
            setSponsor(data.sponsor);
            console.log('🎯 Valid popup sponsor set!');
          } else {
            console.log('⚠️ Sponsor not active or not popup size');
            setError('No active popup sponsor');
          }
        } else {
          console.log('❌ No sponsor returned from API');
          setError('No popup sponsor found');
        }
      } catch (error) {
        console.error('❌ Error fetching popup sponsor:', error);
        setError('Could not load the popup');
      } finally {
        if (isMounted.current) {
          setLoading(false);
        }
      }
    };

    fetchPopupSponsor();

    return () => {
      isMounted.current = false;
    };
  }, []);

  // ============================================================
  // TRACK IMPRESSION
  // ============================================================

  const trackImpression = useCallback(async (sponsorId: number) => {
    try {
      await fetch('/api/public/sponsor/impression', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sponsorId, placement: 'popup' }),
      });
      console.log('📊 Impression tracked for sponsor:', sponsorId);
    } catch (error) {
      console.error('Error tracking impression:', error);
    }
  }, []);

  // ============================================================
  // TRACK CLICK
  // ============================================================

  const trackClick = useCallback(async (sponsorId: number) => {
    try {
      await fetch('/api/public/sponsor/click', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sponsorId, placement: 'popup' }),
      });
      console.log('🖱️ Click tracked for sponsor:', sponsorId);
    } catch (error) {
      console.error('Error tracking click:', error);
    }
  }, []);

  // ============================================================
  // POPUP LOGIC
  // ============================================================

  useEffect(() => {
    // Only proceed if we have a valid popup sponsor
    if (!sponsor) {
      console.log('⏳ No sponsor yet, waiting...');
      return;
    }

    if (sponsor.size !== 'popup' || !sponsor.is_active) {
      console.log('⚠️ Sponsor not valid for popup');
      return;
    }

    if (!isMounted.current) return;

    // Clear any existing timer
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    // Check if popup was shown in last 24 hours
    const lastPopup = getCookie('popup_last_shown');
    if (lastPopup) {
      const lastShown = parseInt(lastPopup);
      const hoursSince = (Date.now() - lastShown) / (1000 * 60 * 60);
      if (hoursSince < 24) {
        console.log(`⏰ Popup shown ${Math.round(hoursSince)} hours ago, skipping (24h cooldown)`);
        return;
      }
    }

    // Check if popup was closed
    const popupClosed = getCookie('popup_closed');
    if (popupClosed === 'true') {
      console.log('❌ Popup was closed, skipping');
      return;
    }

    const countImpression = () => {
      if (hasTrackedImpression.current) return;
      hasTrackedImpression.current = true;
      trackImpression(sponsor.id);
    };

    const show = () => {
      if (!isMounted.current) return;
      console.log('🎯 POPUP SHOWING NOW!');
      setIsVisible(true);
      setCookie('popup_last_shown', String(Date.now()));
    };

    // Phones: never on the first page of a visit, then only after half the page or 30 seconds,
    // once per session. The impression is counted when it is really shown.
    const past = pastFirstPage(window.sessionStorage, pathname);
    if (window.matchMedia(PHONE_QUERY).matches) {
      if (!past || shownThisSession(window.sessionStorage)) return;

      let done = false;
      const showOnPhone = () => {
        if (done) return;
        done = true;
        window.removeEventListener('scroll', onScroll);
        markShown(window.sessionStorage);
        countImpression();
        show();
      };
      const onScroll = () => {
        if (scrolledHalf(window.scrollY, window.innerHeight, document.documentElement.scrollHeight)) showOnPhone();
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      timerRef.current = setTimeout(showOnPhone, PHONE_STAY_MS);

      return () => {
        window.removeEventListener('scroll', onScroll);
        if (timerRef.current) clearTimeout(timerRef.current);
      };
    }

    countImpression();

    console.log(`⏳ Popup will show in 5.5 minutes...`);

    // Popup delay — 333000 ms = 5.5 minutes (production-style delay).
    // For fast local testing, change to 5000 (5 s).
    timerRef.current = setTimeout(show, 333000);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, [sponsor, trackImpression, pathname]);

  const close = useCallback(() => {
    console.log('❌ User closed popup');
    setIsClosed(true);
    setIsVisible(false);
    setCookie('popup_closed', 'true');
  }, []);

  // Keyboard users start on the close button, can use Escape, and go back to where they were.
  useEffect(() => {
    if (!isVisible || isClosed) return;
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, [isVisible, isClosed, close]);

  // ============================================================
  // RENDER
  // ============================================================

  // Loading state
  if (loading) {
    console.log('⏳ Loading popup...');
    return null;
  }

  // Error state - show nothing but log
  if (error || !sponsor) {
    console.log('❌ No popup to show:', error || 'No sponsor');
    return null;
  }

  // Check if valid
  if (!sponsor.is_active || sponsor.size !== 'popup') {
    console.log('⚠️ Sponsor not active or not popup size');
    return null;
  }

  // Not visible or closed
  if (!isVisible || isClosed) {
    return null;
  }

  console.log('✅ Rendering popup!');

  return (
    // Phones: a panel at the bottom, at most half the screen, with the page still usable above it.
    // From 768px: the same full overlay as before.
    <div
      role="dialog"
      aria-label="Advertisement"
      className="fixed inset-x-0 bottom-0 z-[100] px-3 pb-3 md:inset-0 md:flex md:items-center md:justify-center md:p-4 md:bg-black/60 md:backdrop-blur-sm"
    >
      <div className="relative w-full max-w-2xl mx-auto pt-12 md:pt-0">
        {/* Close Button - TOP RIGHT */}
        <button
          ref={closeRef}
          type="button"
          onClick={close}
          className="absolute top-0 right-0 md:-top-4 md:-right-4 z-20 flex w-11 h-11 items-center justify-center bg-black/80 hover:bg-black text-white transition-colors border border-white/40"
          aria-label="Close popup"
        >
          <X size={22} strokeWidth={1.5} />
        </button>

        {/* Popup Content */}
        <div 
          className="w-full max-h-[45vh] overflow-auto bg-white shadow-2xl border border-border-gray [&_img]:max-w-full [&_img]:h-auto md:max-h-none md:overflow-visible md:bg-transparent md:shadow-none md:border-0"
          onClick={() => trackClick(sponsor.id)}
        >
          <div 
            className="w-full"
            dangerouslySetInnerHTML={{ __html: sponsor.code }}
          />
        </div>
      </div>
    </div>
  );
}
