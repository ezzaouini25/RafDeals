import { formatDay, hasTermColumns } from '@/lib/item-terms';

interface Terms {
  requirements?: string | null;
  cost_note?: string | null;
  expires_at?: string | Date | null;
  last_checked_at?: string | Date | null;
  checked_by?: string | null;
}

// What we checked about an offer or deal. Nothing is shown until somebody filled something in.
export default function TermsChecked({ item }: { item: Terms }) {
  if (!hasTermColumns(item)) return null;
  const end = formatDay(item.expires_at);
  const checked = formatDay(item.last_checked_at);
  if (!item.requirements && !item.cost_note && !end && !checked) return null;

  const term = 'text-sm font-bold text-navy';
  const value = 'mt-1 text-base text-gray-text leading-relaxed break-words';

  return (
    <section aria-labelledby="terms-checked" className="mx-4 sm:mx-10 mt-6 sm:mt-10 border border-border-gray bg-light-gray/60 p-4 sm:p-6">
      <h2 id="terms-checked" className="text-lg font-black text-navy">Terms we checked</h2>
      <dl className="mt-3 space-y-3">
        {item.requirements && (
          <div>
            <dt className={term}>Requirements</dt>
            <dd className={`${value} whitespace-pre-line`}>{item.requirements}</dd>
          </div>
        )}
        {item.cost_note && (
          <div>
            <dt className={term}>Cost after any promotion</dt>
            <dd className={value}>{item.cost_note}</dd>
          </div>
        )}
        {end && (
          <div>
            <dt className={term}>End date</dt>
            <dd className={value}>{end}</dd>
          </div>
        )}
      </dl>
      {checked && (
        <p className="mt-3 pt-3 border-t border-border-gray text-sm font-semibold text-navy">
          Last checked: {checked}{item.checked_by ? ` by ${item.checked_by}` : ''}
        </p>
      )}
    </section>
  );
}
