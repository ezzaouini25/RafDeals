// The first thing to read on an offer or deal page: who, how much, the main condition, the
// facts that were filled in, the button. Every row that has no value is left out.
import PromoCode from '@/components/ui/PromoCode';
import type { Fact } from '@/lib/offer-display';

interface ItemSummaryProps {
  merchant?: string | null;
  rewardLabel: string;
  reward?: string | null;
  condition?: string | null;
  facts?: Fact[];
  promoCode?: string | null;
  children: React.ReactNode;
}

const term = 'text-xs font-bold uppercase tracking-wider text-gray-text';

export default function ItemSummary({ merchant, rewardLabel, reward, condition, facts = [], promoCode, children }: ItemSummaryProps) {
  const hasList = merchant || reward || condition || promoCode || facts.length > 0;
  return (
    <div className="mt-6 max-w-xl bg-white text-navy border-l-4 border-yellow shadow-xl p-4 sm:p-6">
      {hasList && (
        <dl className="mb-4 grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
          {merchant && (
            <div className="min-w-0">
              <dt className={term}>Merchant</dt>
              <dd className="text-lg font-black leading-snug break-words">{merchant}</dd>
            </div>
          )}
          {reward && (
            <div className="min-w-0 sm:col-span-2">
              <dt className={term}>{rewardLabel}</dt>
              <dd className="text-lg font-black leading-snug break-words">{reward}</dd>
            </div>
          )}
          {condition && (
            <div className="min-w-0 sm:col-span-2">
              <dt className={term}>Main condition</dt>
              <dd className="text-base leading-relaxed break-words">{condition}</dd>
            </div>
          )}
          {promoCode && (
            <div className="min-w-0 sm:col-span-2">
              <dt className={term}>Promo code</dt>
              <dd className="mt-1"><PromoCode code={promoCode} /></dd>
            </div>
          )}
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0">
              <dt className={term}>{fact.label}</dt>
              <dd className="text-base leading-relaxed break-words">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </div>
  );
}
