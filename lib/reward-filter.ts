// The list-page filters on the reward fields. They work on the cards that the page already
// loaded in full, so they add no query. An item without a value is never offered as an
// option, and a filter that nothing can satisfy is not shown.
import { AUDIENCES, PAYMENT_METHODS, REWARD_TYPES, labelOf, listOf, type Choice } from './offer-vocab';

export interface RewardFilters {
  type: string;
  payment: string;
  audience: string;
}

export const NO_REWARD_FILTERS: RewardFilters = { type: 'all', payment: 'all', audience: 'all' };

export const rewardFiltersActive = (filters: RewardFilters) =>
  filters.type !== 'all' || filters.payment !== 'all' || filters.audience !== 'all';

interface Filterable {
  reward_type?: string | null;
  payment_methods?: string | null;
  audience?: string | null;
}

export function matchesRewardFilters(item: Filterable, filters: RewardFilters): boolean {
  if (filters.type !== 'all' && item.reward_type !== filters.type) return false;
  if (filters.payment !== 'all' && !listOf(item.payment_methods).includes(filters.payment)) return false;
  // "Everyone" also fits a visitor who is new or existing
  if (filters.audience !== 'all' && item.audience !== filters.audience && item.audience !== 'everyone') return false;
  return true;
}

export interface RewardFilterOptions {
  types: Choice[];
  payments: Choice[];
  audiences: Choice[];
}

// Only the words that at least one item has, in vocabulary order
export function rewardFilterOptions(items: Filterable[]): RewardFilterOptions {
  const used = (pick: (item: Filterable) => string[]) => new Set(items.flatMap(pick));
  const types = used((item) => (item.reward_type ? [item.reward_type] : []));
  const payments = used((item) => listOf(item.payment_methods));
  const audiences = used((item) => (item.audience ? [item.audience] : []));
  const keep = (choices: Choice[], set: Set<string>) => choices.filter((choice) => set.has(choice.value));
  return {
    types: keep(REWARD_TYPES, types),
    payments: keep(PAYMENT_METHODS, payments),
    // "Everyone" is not an option of its own: it fits both
    audiences: keep(AUDIENCES.filter((choice) => choice.value !== 'everyone'), audiences),
  };
}

export const optionLabel = (choices: Choice[], value: string) => labelOf(choices, value) ?? value;
