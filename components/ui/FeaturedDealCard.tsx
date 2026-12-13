import type { OfferCardData } from '@/lib/listing';
import ItemCard from '@/components/ui/ItemCard';

interface FeaturedDealCardProps {
  deal: OfferCardData;
  className?: string;
}

// A deal shown inside an article: the shared item card (components/ui/ItemCard.tsx)
export default function FeaturedDealCard({ deal, className }: FeaturedDealCardProps) {
  if (!deal) return null;
  return <ItemCard item={deal} section="deals" className={className} />;
}
