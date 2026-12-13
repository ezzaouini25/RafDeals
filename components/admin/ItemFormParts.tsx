'use client';

// The reward, condition, audience and payment parts of the offer and deal forms, and the
// live preview card. The words and the checks come from lib/offer-vocab.ts and
// lib/reward-fields.ts, the same ones the server uses.

import { useId } from 'react';
import ItemCard, { type ItemSection } from '@/components/ui/ItemCard';
import { excerpt, type OfferCardData } from '@/lib/listing';
import {
  AUDIENCES, MAX_CONDITION, MAX_PROMO_CODE, PAYMENT_METHODS, REWARD_DELIVERY, REWARD_TYPES, REWARD_UNITS,
  type Choice, listOf,
} from '@/lib/offer-vocab';
import { rewardLine } from '@/lib/offer-display';
import { emptyReward, fieldsOf, readRewardFields, type RewardField, type RewardTable } from '@/lib/reward-fields';

export type RewardValues = Record<RewardField, string>;

export const emptyRewardValues = (): RewardValues => emptyReward();

// The stored values of an offer or deal, or null when the database has no such columns
export function rewardFrom(item: Record<string, unknown>): RewardValues | null {
  if (!('reward_type' in item)) return null;
  const values = emptyRewardValues();
  for (const name of Object.keys(values) as RewardField[]) {
    const stored = item[name];
    values[name] = stored === null || stored === undefined ? '' : String(stored);
  }
  // 300.00 is typed as 300
  if (/^\d+\.00$/.test(values.reward_amount)) values.reward_amount = values.reward_amount.slice(0, -3);
  return values;
}

// The text of the first problem in what is typed, as the server would say it; null if there is none
export function rewardProblem(values: RewardValues, table: RewardTable): string | null {
  const read = readRewardFields({ get: (name: string) => (name in values ? values[name as RewardField] : null) }, table);
  return read.error ?? null;
}

// Adds the reward values to the form that is sent; regions come from the country list
export function appendReward(data: FormData, values: RewardValues, table: RewardTable, countries: string | string[] | null | undefined) {
  for (const name of fieldsOf(table)) data.append(name, values[name]);
  const list = Array.isArray(countries) ? countries : listOf(countries);
  data.set('eligible_regions', list.length > 0 ? list.join(',') : 'GLOBAL');
}

export const labelClass = 'block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-white/60 mb-1.5';
export const hintClass = 'mt-1 text-xs text-slate-600 dark:text-white/50';
export const inputClass =
  'w-full min-h-11 px-4 py-2.5 bg-white dark:bg-white/5 border border-slate-300 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors';

// A card of the form with a title and a line that says what it is for
export function FormSection({ title, help, children }: { title: string; help?: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 p-4 sm:p-6">
      <h2 id={id} className="text-lg font-bold text-slate-900 dark:text-white">{title}</h2>
      {help && <p className="mt-1 mb-4 text-sm text-slate-600 dark:text-white/60">{help}</p>}
      <div className={`space-y-4 ${help ? '' : 'mt-4'}`}>{children}</div>
    </section>
  );
}

function Field({ label, hint, children, id }: { label: string; hint?: string; children: (props: { id: string; 'aria-describedby'?: string }) => React.ReactNode; id: string }) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>{label}</label>
      {children({ id, 'aria-describedby': hint ? `${id}-hint` : undefined })}
      {hint && <p id={`${id}-hint`} className={hintClass}>{hint}</p>}
    </div>
  );
}

// Several words of a fixed list, as buttons that are on or off
export function ChipPicker({ legend, hint, options, value, onChange }: {
  legend: string;
  hint: string;
  options: Choice[];
  value: string;
  onChange: (value: string) => void;
}) {
  const hintId = useId();
  const chosen = new Set(listOf(value));
  const toggle = (word: string) => {
    const next = new Set(chosen);
    if (next.has(word)) next.delete(word);
    else next.add(word);
    onChange(options.filter((option) => next.has(option.value)).map((option) => option.value).join(','));
  };
  return (
    <fieldset aria-describedby={hintId}>
      <legend className={labelClass}>{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const on = chosen.has(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(option.value)}
              className={`min-h-11 px-3 text-sm font-medium border transition-colors ${
                on
                  ? 'bg-yellow text-slate-950 border-yellow'
                  : 'bg-white dark:bg-white/5 text-slate-700 dark:text-white/70 border-slate-300 dark:border-white/10 hover:border-yellow'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <p id={hintId} className={hintClass}>{hint}</p>
    </fieldset>
  );
}

interface PartProps {
  values: RewardValues;
  onChange: (values: RewardValues) => void;
}

const choiceOptions = (choices: Choice[], empty: string) => (
  <>
    <option value="">{empty}</option>
    {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
  </>
);

// Reward type, amount, unit, (promo code), and the headline they make
export function RewardBlock({ values, onChange, table }: PartProps & { table: RewardTable }) {
  const base = useId();
  const set = (name: RewardField) => (event: { target: { value: string } }) => onChange({ ...values, [name]: event.target.value });
  const line = rewardLine(values);
  const problem = rewardProblem(values, table);
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Field id={`${base}-type`} label="Reward type" hint="What the visitor gets.">
          {(p) => <select {...p} value={values.reward_type} onChange={set('reward_type')} className={inputClass}>{choiceOptions(REWARD_TYPES, '— None —')}</select>}
        </Field>
        <Field id={`${base}-amount`} label="Reward amount" hint="A number, for example 300 or 12.50. Leave empty if there is none.">
          {(p) => <input {...p} type="text" inputMode="decimal" value={values.reward_amount} onChange={set('reward_amount')} placeholder="300" className={inputClass} />}
        </Field>
        <Field id={`${base}-unit`} label="Unit" hint="Currency, percent, days or points.">
          {(p) => <select {...p} value={values.reward_unit} onChange={set('reward_unit')} className={inputClass}>{choiceOptions(REWARD_UNITS, '— None —')}</select>}
        </Field>
      </div>

      {table === 'deals' && (
        <Field id={`${base}-promo`} label="Promo code" hint={`Optional. Letters, numbers, - and _ only, ${MAX_PROMO_CODE} characters at most. Shown on the deal page.`}>
          {(p) => <input {...p} type="text" maxLength={MAX_PROMO_CODE} value={values.promo_code} onChange={set('promo_code')} placeholder="SAVE20" className={inputClass} />}
        </Field>
      )}

      <p className="px-3 py-2 border-l-4 border-yellow bg-slate-50 dark:bg-white/5 text-sm text-slate-800 dark:text-white/80" aria-live="polite">
        <span className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-white/60">Headline on the card</span>
        {problem ? (
          <span className="text-rose-700 dark:text-rose-300">{problem}</span>
        ) : line ? (
          <span className="font-semibold">{line}</span>
        ) : (
          <span>Choose a type or an amount to build the headline. Until then the old payout text is shown.</span>
        )}
      </p>
    </>
  );
}

export function ConditionField({ values, onChange }: PartProps) {
  const id = useId();
  return (
    <Field id={id} label="Main condition" hint={`One line, added to the headline, for example: after $500 spending within 90 days. No links or tags. ${values.main_condition.length}/${MAX_CONDITION}`}>
      {(p) => (
        <input {...p} type="text" maxLength={MAX_CONDITION} value={values.main_condition}
          onChange={(event) => onChange({ ...values, main_condition: event.target.value })}
          placeholder="after $500 spending within 90 days" className={inputClass} />
      )}
    </Field>
  );
}

export function AudienceField({ values, onChange }: PartProps) {
  const id = useId();
  return (
    <Field id={id} label="Who can get it" hint="New customers only, existing customers, or everyone.">
      {(p) => (
        <select {...p} value={values.audience} onChange={(event) => onChange({ ...values, audience: event.target.value })} className={inputClass}>
          {choiceOptions(AUDIENCES, '— Not stated —')}
        </select>
      )}
    </Field>
  );
}

export function PaymentBlock({ values, onChange }: PartProps) {
  return (
    <>
      <ChipPicker
        legend="Payment methods"
        hint="How a visitor can pay or fund the account. Pick only what the merchant really accepts."
        options={PAYMENT_METHODS}
        value={values.payment_methods}
        onChange={(payment_methods) => onChange({ ...values, payment_methods })}
      />
      <ChipPicker
        legend="Reward arrives as"
        hint="How the reward reaches the visitor."
        options={REWARD_DELIVERY}
        value={values.reward_delivery}
        onChange={(reward_delivery) => onChange({ ...values, reward_delivery })}
      />
    </>
  );
}

// ---------------------------------------------------------------- preview

export interface PreviewInput {
  title: string;
  slug: string;
  content: string;
  brand_name: string;
  pay_name: string;
  payout_amount: string;
  country: string | string[];
  cover_image: string | null;
  is_boosted: boolean;
  verified_date: string;
  category_name: string | null;
  expires_at?: string;
  last_checked_at?: string;
}

// The card as the public list will show it, from what is typed now
export function ItemPreview({ section, input, reward }: { section: ItemSection; input: PreviewInput; reward: RewardValues | null }) {
  const country = Array.isArray(input.country) ? input.country.join(',') : input.country;
  const item = {
    id: 0,
    title: input.title.trim() || 'Your title',
    slug: input.slug || 'preview',
    content: excerpt(input.content),
    brand_name: input.brand_name || undefined,
    pay_name: input.pay_name,
    payout_amount: input.payout_amount || null,
    rating: null,
    cover_image: input.cover_image,
    is_boosted: input.is_boosted ? 1 : 0,
    verified_date: input.verified_date || null,
    last_checked_at: input.last_checked_at || null,
    expires_at: input.expires_at || null,
    country,
    category_name: input.category_name,
    views: 0,
    created_at: '',
    meta_keywords: null,
    category: null,
    ...(reward
      ? {
          reward_type: reward.reward_type || null,
          reward_amount: reward.reward_amount || null,
          reward_unit: reward.reward_unit || null,
          main_condition: reward.main_condition || null,
          audience: reward.audience || null,
          payment_methods: reward.payment_methods || null,
          // the same rule as on save: no country chosen means global
          eligible_regions: country || 'GLOBAL',
        }
      : {}),
  } as unknown as OfferCardData;

  return (
    <section aria-label="Preview of the card" className="bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 p-4 sm:p-6">
      <h2 className="text-lg font-bold text-slate-900 dark:text-white">Card preview</h2>
      <p className="mt-1 mb-4 text-sm text-slate-600 dark:text-white/60">How this {section === 'offers' ? 'offer' : 'deal'} looks in the public lists.</p>
      <div className="max-w-sm">
        <ItemCard item={item} section={section} preview />
      </div>
    </section>
  );
}
