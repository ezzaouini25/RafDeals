import type { OfferCardData } from '@/lib/listing';
import ItemCard from '@/components/ui/ItemCard';

interface DealCardProps {
  deal: OfferCardData;
  className?: string;
  variant?: 'default' | 'compact';
}

// The deal card is the shared item card (components/ui/ItemCard.tsx)
export default function DealCard({ deal, className, variant = 'default' }: DealCardProps) {
  return <ItemCard item={deal} section="deals" className={className} variant={variant} />;
}
