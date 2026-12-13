'use client';

import { useEffect } from 'react';
import { applyConsent, type HeldScript } from '@/lib/consent';
import { currentConsent, onConsentChange } from '@/lib/use-consent';

// Loads Google Analytics and the held admin scripts, only after "Accept"
export default function ConsentLoader({ gaId, scripts }: { gaId: string; scripts: HeldScript[] }) {
  useEffect(() => {
    // Read here, not during rendering: the server does not know the choice
    const apply = () => applyConsent(currentConsent(), window, document, gaId, scripts);
    apply();
    return onConsentChange(apply);
  }, [gaId, scripts]);

  return null;
}
