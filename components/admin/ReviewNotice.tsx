'use client';

import { useAdmin } from '@/app/admin/layout';

// On the "new" screens, for accounts that cannot publish. The server saves their items
// unpublished whatever the form says.
export default function ReviewNotice() {
  if (useAdmin().can('content.publish')) return null;
  return (
    <p className="mt-2 px-3 py-2 border border-amber-500/30 bg-amber-500/10 text-xs font-medium text-amber-700 dark:text-amber-300">
      This will be saved unpublished and sent for review. The publish and featured switches have no effect.
    </p>
  );
}
