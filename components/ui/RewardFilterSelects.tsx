'use client';

import { useMemo } from 'react';
import { rewardFilterOptions, type RewardFilters } from '@/lib/reward-filter';

interface Props {
  items: Array<{ reward_type?: string | null; payment_methods?: string | null; audience?: string | null }>;
  filters: RewardFilters;
  onChange: (filters: RewardFilters) => void;
}

const SELECT = 'h-11 min-w-[140px] cursor-pointer border border-border-gray bg-white px-3 text-sm text-mid-navy outline-none transition-all';

// Up to three selects: reward type, payment method, audience. Each appears only if some item has a value for it.
export default function RewardFilterSelects({ items, filters, onChange }: Props) {
  const options = useMemo(() => rewardFilterOptions(items), [items]);
  const select = (key: keyof RewardFilters, label: string, all: string, choices: { value: string; label: string }[]) =>
    choices.length === 0 ? null : (
      <label className="flex items-center">
        <span className="sr-only">{label}</span>
        <select value={filters[key]} onChange={(event) => onChange({ ...filters, [key]: event.target.value })} className={SELECT}>
          <option value="all">{all}</option>
          {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
        </select>
      </label>
    );
  return (
    <>
      {select('type', 'Reward type', 'Any reward', options.types)}
      {select('payment', 'Payment method', 'Any payment method', options.payments)}
      {select('audience', 'Who can get it', 'Anyone', options.audiences)}
    </>
  );
}
