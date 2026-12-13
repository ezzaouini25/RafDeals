'use client';

import { useState, useEffect } from 'react';
import { AD_SIZES, type Ad, type AdSlot } from '@/lib/ad-sizes';
import { useIsBrowser } from '@/lib/use-browser';
import { adNeedsConsent } from '@/lib/consent';
import { useConsent } from '@/lib/use-consent';

interface GoogleAdSenseProps {
  placement: AdSlot;
  className?: string;
  // Loaded on the server (see ServerAds). Without it the slot stays empty.
  ads?: Ad[];
}

const NO_ADS: Ad[] = [];

// ============================================================
// DEVICE DETECTION
// ============================================================

const getDevice = (): 'mobile' | 'tablet' | 'desktop' => {
  if (typeof window === 'undefined') return 'desktop';
  const width = window.innerWidth;
  if (width < 768) return 'mobile';
  if (width < 1024) return 'tablet';
  return 'desktop';
};

// ============================================================
// VIEWPORT WIDTH
// ============================================================

const useViewportWidth = () => {
  const [width, setWidth] = useState(1200);
  useEffect(() => {
    const handleResize = () => setWidth(window.innerWidth);
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  return width;
};

// ============================================================
// MAIN COMPONENT
// ============================================================

export default function GoogleAdSense({
  placement,
  className = '',
  ads = NO_ADS
}: GoogleAdSenseProps) {
  const [ad, setAd] = useState<Ad | null>(null);

  const viewportWidth = useViewportWidth();
  const consented = useConsent() === 'accepted';

  // The exact size for this device. Empty on the server: no ad is written there.
  const isBrowser = useIsBrowser();
  const size: string = isBrowser ? AD_SIZES[placement]?.[getDevice()] ?? '' : '';
  const [exactW, exactH] = size.split('x').map(Number);
  const dimensions = {
    width: exactW > 0 ? Math.min(exactW, viewportWidth - 32) : 300,
    height: exactH || 250,
  };

  // A random ad of the exact size, chosen in the browser
  useEffect(() => {
    const matching = ads.filter((item) => item.size === size && (consented || !adNeedsConsent(item.ad_data)));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the ad is picked at random in the browser only
    setAd(matching.length ? matching[Math.floor(Math.random() * matching.length)] : null);
  }, [size, ads, consented]);

  // ============================================================
  // ✅ NO AD → RENDER NOTHING
  // ============================================================
  if (!ad) {
    return null;
  }

  // ============================================================
  // RENDER AD (EXACT DIMENSIONS)
  // ============================================================

  return (
    <div className={`flex justify-center ${className}`}>
      <div
        className="relative border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-950 overflow-hidden"
        style={{ width: dimensions.width, height: dimensions.height }}
      >
        {/* OVERLAY HEADER */}
        <div className="absolute top-0 left-0 z-10 inline-flex items-center gap-1.5 px-2 py-[4px] bg-black/75 backdrop-blur-sm pointer-events-none select-none">
          <span className="text-[10px] font-medium uppercase tracking-wider text-white/90 leading-none">
            Advertisements
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-emerald-400 leading-none">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
            </span>
            Ad
          </span>
        </div>

        {/* AD CONTENT */}
        <div
          className="w-full h-full flex items-center justify-center"
          dangerouslySetInnerHTML={{ __html: ad.ad_data }}
        />
      </div>
    </div>
  );
}