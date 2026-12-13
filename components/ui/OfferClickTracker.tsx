'use client';

import { ReactNode, useState } from 'react';
import { AFFILIATE_NOTICE, AFFILIATE_REL } from '@/lib/affiliate';

interface OfferClickTrackerProps {
  offerLink: string;
  slug: string;
  id: number;
  className?: string;
  // Color of the notice, which must be readable on the background behind the button
  noticeClassName?: string;
  children: ReactNode;
}

export default function OfferClickTracker({ 
  offerLink, 
  slug, 
  id, 
  className = '', 
  noticeClassName = 'text-gray-text',
  children 
}: OfferClickTrackerProps) {
  // ✅ Prevent double tracking
  const [isTracking, setIsTracking] = useState(false);

  const handleClick = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    // ✅ 1. Stop the default link behavior
    e.preventDefault();

    // ✅ 2. If already tracking, ignore
    if (isTracking) return;
    setIsTracking(true);

    try {
      // ✅ 3. Track the click in the database
      await fetch('/api/public/offers/track-click', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ slug, id }),
      });
    } catch (error) {
      // Silent fail - don't block navigation
      console.error('Error tracking offer click:', error);
    }

    // ✅ 4. Open the link manually AFTER tracking
    window.open(offerLink, '_blank', 'noopener,noreferrer');

    // ✅ 5. Reset tracking state after 1 second
    setTimeout(() => setIsTracking(false), 1000);
  };

  return (
    <>
      <p className={`mb-2 text-sm leading-snug ${noticeClassName}`}>{AFFILIATE_NOTICE}</p>
      <a
        href={offerLink}
        target="_blank"
        rel={AFFILIATE_REL}
        onClick={handleClick}
        className={className}
      >
        {children}
      </a>
    </>
  );
}