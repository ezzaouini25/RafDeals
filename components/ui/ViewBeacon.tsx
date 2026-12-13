'use client';

import { useEffect } from 'react';

interface ViewBeaconProps {
  type: 'offer' | 'deal' | 'article';
  id: number;
}

// Counts one view per item per browser session.
export default function ViewBeacon({ type, id }: ViewBeaconProps) {
  useEffect(() => {
    const send = () => {
      const key = `viewed:${type}:${id}`;
      try {
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, '1');
      } catch {
        // Storage can be blocked; the view is still worth counting.
      }
      navigator.sendBeacon?.('/api/public/track', JSON.stringify({ type, id }));
    };

    // A prerendered page has not been seen yet: wait until the visitor opens it.
    const doc = document as Document & { prerendering?: boolean };
    if (!doc.prerendering) {
      send();
      return;
    }
    document.addEventListener('prerenderingchange', send, { once: true });
    return () => document.removeEventListener('prerenderingchange', send);
  }, [type, id]);

  return null;
}
