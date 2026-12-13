import type { OfferCardData } from '@/lib/listing';
import ItemCard from '@/components/ui/ItemCard';

interface OfferCardProps {
  offer: OfferCardData;
  className?: string;
  variant?: 'default' | 'compact';
}

// The offer card is the shared item card (components/ui/ItemCard.tsx)
export default function OfferCard({ offer, className, variant = 'default' }: OfferCardProps) {
  return <ItemCard item={offer} section="offers" className={className} variant={variant} />;
}
