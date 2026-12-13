import Image from '@/components/ui/SiteImage';
import Link from 'next/link';
import { ArrowRight, CalendarClock } from 'lucide-react';
import CheckBadge from '@/components/ui/CheckBadge';
import type { OfferCardData } from '@/lib/listing';
import { cn } from '@/lib/utils';
import { rewardText, itemChips } from '@/lib/offer-display';
import { formatDay, hasEnded } from '@/lib/item-terms';

export type ItemSection = 'offers' | 'deals';

interface ItemCardProps {
  item: OfferCardData;
  section: ItemSection;
  variant?: 'default' | 'compact';
  className?: string;
  // The admin preview: the same card, but the title is not a link
  preview?: boolean;
}

const OLD_LABEL: Record<ItemSection, string> = { offers: 'Payout', deals: 'Offer Value' };
const BUTTON = 'inline-flex min-h-11 w-full items-center justify-center gap-2 bg-yellow px-5 py-2.5 text-sm font-bold text-navy transition-colors group-hover:bg-yellow-hover';

// One card for offers and deals: image, category, title, the reward line, up to three chips,
// the end date, a real check date, one button. Every part that has no data is left out.
// The title is the one link of the card and it covers the whole card, so the card is one
// big target for a finger and one stop for a keyboard.
export default function ItemCard({ item, section, variant = 'default', className, preview = false }: ItemCardProps) {
  const href = `/${section}/${item.slug}`;
  const category = item.category_name || item.category?.name || null;
  const brand = item.brand_name?.trim() || null;
  const reward = rewardText(item);
  const chips = itemChips(item);
  const ended = hasEnded(item);
  const end = !ended ? formatDay(item.expires_at) : null;
  const excerpt = item.content ? (item.content.length > 100 ? `${item.content.slice(0, 100)}...` : item.content) : null;

  // The old reward text keeps its own label, as before the structured fields existed
  const label = reward.structured ? 'Reward' : item.pay_name?.trim() || OLD_LABEL[section];
  const value = reward.text || 'Check Details';

  const title = preview ? (
    <span>{item.title}</span>
  ) : (
    <Link href={href} className="after:absolute after:inset-0 after:content-['']">{item.title}</Link>
  );

  if (variant === 'compact') {
    return (
      <article className={cn('group relative flex items-stretch overflow-hidden border border-border-gray bg-white shadow-sm transition-shadow hover:shadow-md focus-within:shadow-md', className)}>
        <div className="relative w-20 shrink-0 bg-light-gray sm:w-28">
          <Image
            src={item.cover_image || 'https://picsum.photos/seed/placeholder/200/200'}
            alt=""
            fill
            referrerPolicy="no-referrer"
            className="object-cover"
            sizes="112px"
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 p-3">
          <div className="min-w-0">
            {brand && <p className="truncate text-xs font-semibold text-amber-800">{brand}</p>}
            <h3 className="line-clamp-2 text-sm font-bold leading-snug text-navy group-hover:underline">{title}</h3>
            <p className="mt-1 line-clamp-2 text-sm text-gray-text">{value}</p>
          </div>
          <div className="flex items-center justify-between gap-2">
            <CheckBadge item={item} size={12} className="text-xs" />
            <span className="inline-flex min-h-11 items-center gap-1 bg-yellow px-3 text-sm font-bold text-navy group-hover:bg-yellow-hover">
              View <ArrowRight size={14} aria-hidden />
            </span>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className={cn('group relative flex h-full flex-col overflow-hidden border border-border-gray bg-white shadow-sm transition-shadow hover:shadow-md focus-within:shadow-md', className)}>
      <div className="relative aspect-[16/9] overflow-hidden bg-light-gray">
        <Image
          src={item.cover_image || 'https://picsum.photos/seed/placeholder/800/500'}
          alt=""
          fill
          referrerPolicy="no-referrer"
          className="object-cover transition-transform duration-300 group-hover:scale-105"
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
        />
        {item.is_boosted === 1 && (
          <span className="absolute right-3 top-3 bg-yellow px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-navy">Featured</span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <div className="flex min-h-5 items-center justify-between gap-3 text-xs">
          <span className="truncate font-bold uppercase tracking-wider text-navy/70">{category}</span>
          <CheckBadge item={item} className="shrink-0 text-xs" />
        </div>

        <div className="min-w-0">
          {brand && <p className="truncate text-sm font-semibold text-amber-800">{brand}</p>}
          <h3 className="line-clamp-2 min-h-[2.75rem] text-base font-bold leading-snug text-navy group-hover:underline">{title}</h3>
        </div>

        <div className="border-l-4 border-yellow bg-light-gray px-3 py-2">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-text">{label}</p>
          <p className="mt-0.5 line-clamp-2 text-sm font-bold leading-snug text-navy">{value}</p>
        </div>

        {chips.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Details">
            {chips.map((chip) => (
              <li key={chip.key} className="border border-border-gray bg-white px-2 py-1 text-xs font-medium text-navy">{chip.text}</li>
            ))}
          </ul>
        )}

        {excerpt && <p className="line-clamp-2 text-sm leading-relaxed text-gray-text">{excerpt}</p>}

        <div className="mt-auto flex flex-col gap-3 pt-1">
          {end && (
            <p className="flex items-center gap-1.5 text-sm text-gray-text">
              <CalendarClock size={14} aria-hidden /> Ends {end}
            </p>
          )}
          <span className={BUTTON}>View details <ArrowRight size={16} aria-hidden /></span>
        </div>
      </div>
    </article>
  );
}
