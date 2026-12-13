'use client';

import { useEffect, useState, type ReactNode } from 'react';

// Mounts its children on one side of the `lg` breakpoint only. Hiding with CSS would
// still run both copies, and each ad copy counts its own impression.
export default function OnBreakpoint({ at, children }: { at: 'mobile' | 'desktop'; children: ReactNode }) {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(min-width: 1024px)');
    const update = () => setMatches(query.matches === (at === 'desktop'));
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [at]);

  return matches ? <>{children}</> : null;
}
