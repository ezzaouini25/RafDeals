import { ShieldCheck } from 'lucide-react';
import { cardCheck } from '@/lib/item-terms';
import { cn } from '@/lib/utils';

// "Verified" only with the month of a real check, "Ended" after the end date, else nothing
export default function CheckBadge({ item, size = 13, className }: { item: object; size?: number; className?: string }) {
  const { ended, month } = cardCheck(item);
  if (ended) return <span className={cn('font-bold text-gray-600', className)}>Ended</span>;
  if (!month) return null;
  return (
    <span className={cn('inline-flex items-center gap-1 font-medium text-emerald-700', className)}>
      <ShieldCheck size={size} />
      <span>Verified {month}</span>
    </span>
  );
}
