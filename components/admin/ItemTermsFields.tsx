'use client';

import { dayOf, ITEM_FIELDS, type ItemField } from '@/lib/item-terms';

export type TermsValues = Record<ItemField, string>;

export const emptyTerms = (): TermsValues =>
  Object.fromEntries(ITEM_FIELDS.map((name) => [name, ''])) as TermsValues;

// The stored values of an offer or deal, or null when the database has no such columns
export function termsFrom(item: Record<string, unknown>): TermsValues | null {
  if (!('last_checked_at' in item)) return null;
  const values = emptyTerms();
  for (const name of ITEM_FIELDS) values[name] = String(item[name] ?? '');
  values.expires_at = dayOf(item.expires_at) ?? '';
  values.last_checked_at = dayOf(item.last_checked_at) ?? '';
  return values;
}

const label = 'block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5';
const hint = 'mt-1 text-xs text-slate-500 dark:text-white/40';
const input = 'w-full px-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors';

export default function ItemTermsFields({ values, onChange }: { values: TermsValues; onChange: (values: TermsValues) => void }) {
  const field = (name: ItemField) => ({
    id: name,
    value: values[name],
    className: input,
    'aria-describedby': `${name}-hint`,
    onChange: (event: { target: { value: string } }) => onChange({ ...values, [name]: event.target.value }),
  });

  return (
    <fieldset className="border border-slate-200 dark:border-white/10 p-4 space-y-4">
      <legend className="px-2 text-sm font-bold text-slate-700 dark:text-white/70">Terms we checked (all optional)</legend>

      <div>
        <label htmlFor="requirements" className={label}>Requirements</label>
        <textarea {...field('requirements')} rows={4} maxLength={5000} />
        <p id="requirements-hint" className={hint}>What a visitor must do to get the reward. The first line is shown as the main condition.</p>
      </div>

      <div>
        <label htmlFor="cost_note" className={label}>Cost after any promotion</label>
        <input {...field('cost_note')} type="text" maxLength={255} />
        <p id="cost_note-hint" className={hint}>For example: $12 a month after the first year.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="expires_at" className={label}>End date</label>
          <input {...field('expires_at')} type="date" />
          <p id="expires_at-hint" className={hint}>Last day it can be used. After that it leaves the lists and its page says it has ended.</p>
        </div>
        <div>
          <label htmlFor="last_checked_at" className={label}>Last checked</label>
          <input {...field('last_checked_at')} type="date" />
          <p id="last_checked_at-hint" className={hint}>The day you really checked these terms. Shown on the public page.</p>
        </div>
      </div>

      <div>
        <label htmlFor="checked_by" className={label}>Checked by</label>
        <input {...field('checked_by')} type="text" maxLength={100} />
        <p id="checked_by-hint" className={hint}>Name shown on the public page next to the date.</p>
      </div>
    </fieldset>
  );
}
