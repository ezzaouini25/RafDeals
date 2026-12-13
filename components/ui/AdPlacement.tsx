'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { SPONSOR_SIZES, type Device, type Sponsor, type SponsorPlacement } from '@/lib/ad-sizes';
import { queueImpression } from '@/lib/impression-queue';
import { adNeedsConsent } from '@/lib/consent';
import { useConsent } from '@/lib/use-consent';

interface AdPlacementProps {
  placement: SponsorPlacement;
  className?: string;
  // Loaded on the server (see ServerAds). Without it the slot stays empty.
  sponsors?: Sponsor[];
}

const NO_SPONSORS: Sponsor[] = [];

// ============================================================
// SVG ICONS
// ============================================================

function StarIcon({ className = '' }: { className?: string }) {
  return (
    <svg className={className} width="7" height="7" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  );
}

function CircleIcon({ className = '' }: { className?: string }) {
  return (
    <svg className={className} width="5" height="5" viewBox="0 0 24 24" fill="currentColor">
      <circle cx="12" cy="12" r="10" />
    </svg>
  );
}

// ============================================================
// DEVICE DETECTION
// ============================================================

function useDeviceDetect() {
  const [device, setDevice] = useState<Device | null>(null);

  useEffect(() => {
    const checkDevice = () => {
      const width = window.innerWidth;
      if (width < 640) setDevice('mobile');
      else if (width >= 640 && width < 1024) setDevice('tablet');
      else setDevice('desktop');
    };
    checkDevice();
    window.addEventListener('resize', checkDevice);
    return () => window.removeEventListener('resize', checkDevice);
  }, []);

  return device;
}

// ============================================================
// VIEWPORT WIDTH
// ============================================================

function useViewportWidth() {
  const [width, setWidth] = useState(1200);
  useEffect(() => {
    const handleResize = () => setWidth(window.innerWidth);
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  return width;
}

// ============================================================
// EXACT SIZE MAPPING
// ============================================================

function getExactSize(placement: SponsorPlacement, device: Device | null): string | null {
  if (!device || placement === 'contact') return null;
  return SPONSOR_SIZES[placement][device];
}

// ============================================================
// GET DISPLAY DURATION
// ============================================================

function getDisplayDuration(isBoosted: boolean): number {
  return isBoosted ? 60000 : 10000;
}

// Boosted first, then the least shown. is_active may arrive as 1, "1" or true.
function pickSponsors(sponsors: Sponsor[], size: string | null): Sponsor[] {
  return sponsors
    .filter((s) => s.size === size && [true, 1, '1', 'true'].includes(s.is_active as any))
    .sort((a, b) => {
      if (a.is_boosted && !b.is_boosted) return -1;
      if (!a.is_boosted && b.is_boosted) return 1;
      return a.impressions - b.impressions;
    });
}

// ============================================================
// MAIN COMPONENT
// ============================================================

export default function AdPlacement({ placement, className = '', sponsors = NO_SPONSORS }: AdPlacementProps) {
  const [currentIndex, setCurrentIndex] = useState(0);

  const device = useDeviceDetect();
  const viewportWidth = useViewportWidth();

  const exactSize = getExactSize(placement, device);
  const [exactW, exactH] = exactSize ? exactSize.split('x').map(Number) : [0, 0];
  const displayWidth = exactW > 0 ? Math.min(exactW, viewportWidth - 32) : 0;
  const displayHeight = exactH;

  const consented = useConsent() === 'accepted';
  const rotation = useMemo(
    () => pickSponsors(consented ? sponsors : sponsors.filter((s) => !adNeedsConsent(s.code)), exactSize),
    [sponsors, exactSize, consented]
  );
  const currentSponsor: Sponsor | null = rotation[currentIndex % rotation.length] ?? null;

  // A new set of sponsors starts from the first one
  const [shownRotation, setShownRotation] = useState(rotation);
  if (rotation !== shownRotation) {
    setShownRotation(rotation);
    setCurrentIndex(0);
  }

  // One impression each time a sponsor is shown; sent in a batch with the other slots.
  const shownId = currentSponsor?.id;
  useEffect(() => {
    if (shownId !== undefined) queueImpression(shownId);
  }, [shownId, exactSize]);

  // ============================================================
  // ROTATION
  // ============================================================

  useEffect(() => {
    if (rotation.length <= 1) return;
    const duration = getDisplayDuration(rotation[currentIndex % rotation.length].is_boosted);
    const timer = setTimeout(() => setCurrentIndex((i) => (i + 1) % rotation.length), duration);
    return () => clearTimeout(timer);
  }, [rotation, currentIndex]);

  // ============================================================
  // TRACKERS
  // ============================================================

  const trackClick = useCallback(async (sponsorId: number) => {
    try {
      await fetch('/api/public/sponsor/click', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sponsorId, placement }),
      });
    } catch (e) {
      console.error(e);
    }
  }, [placement]);

  // ============================================================
  // RENDER: SMALL OVERLAY HEADER
  // ============================================================

  const overlayHeader = (sponsor?: Sponsor) => (
    <div className="absolute top-0 left-0 z-10 inline-flex items-center gap-1.5 px-2 py-[4px] bg-black/75 backdrop-blur-sm pointer-events-none select-none">
      <span className="text-[10px] font-medium uppercase tracking-wider text-white/90 leading-none">
        Sponsored
      </span>

      {sponsor?.is_boosted ? (
        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-wider text-yellow leading-none">
          <StarIcon />
          Featured
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-emerald-400 leading-none">
          <span className="relative flex h-1.5 w-1.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
          </span>
          Ad
        </span>
      )}

      {sponsor?.name && (
        <span className="text-[10px] font-medium text-white/80 truncate max-w-[100px] leading-none">
          {sponsor.name}
        </span>
      )}
    </div>
  );

  // ============================================================
  // RENDER: ROTATION INDICATOR
  // ============================================================

  const rotationIndicator = () => {
    if (rotation.length <= 1 || !currentSponsor) return null;
    return (
      <div className="absolute bottom-1.5 right-1.5 z-10 inline-flex items-center gap-1 bg-black/50 backdrop-blur-sm px-1.5 py-[2px] rounded pointer-events-none select-none">
        <span className="text-[10px] font-medium text-white/70 leading-none">
          {currentIndex + 1}/{rotation.length}
        </span>
        {currentSponsor.is_boosted ? (
          <StarIcon className="text-yellow" />
        ) : (
          <CircleIcon className="text-white/40" />
        )}
      </div>
    );
  };

  // ============================================================
  // DIMENSIONS
  // ============================================================

  const dims = { width: displayWidth || 300, height: displayHeight || 250 };

  // ============================================================
  // ✅ NO SPONSOR → RENDER NOTHING
  // ============================================================
  if (!currentSponsor) {
    return null;
  }

  // ============================================================
  // RENDER AD
  // ============================================================

  return (
    <div className={`flex justify-center ${className}`}>
      <div
        className="relative border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-950 overflow-hidden cursor-pointer"
        style={{ width: dims.width, height: dims.height }}
        onClick={() => trackClick(currentSponsor.id)}
      >
        {overlayHeader(currentSponsor)}
        {rotationIndicator()}

        <div
          className="w-full h-full"
          dangerouslySetInnerHTML={{ __html: currentSponsor.code }}
        />
      </div>
    </div>
  );
}