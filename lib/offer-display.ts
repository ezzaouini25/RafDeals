// What the pages say about the reward of an offer or deal, built from the structured fields
// (lib/offer-vocab.ts). No database here. Nothing is invented: a part that is missing is left
// out, and with no structured fields at all the caller keeps showing the old free text.

import { formatCurrency, formatDecimal } from './format';
import { AUDIENCES, GLOBAL, PAYMENT_METHODS, REWARD_DELIVERY, REWARD_TYPES, labelOf, labelsOf, listOf } from './offer-vocab';

export interface RewardFields {
  reward_type?: string | null;
  reward_amount?: string | number | null;
  reward_unit?: string | null;
  main_condition?: string | null;
  audience?: string | null;
  eligible_regions?: string | null;
  payment_methods?: string | null;
  reward_delivery?: string | null;
  promo_code?: string | null;
  // the old free-text fields and the old country list
  payout_amount?: string | null;
  pay_name?: string | null;
  country?: string | string[] | null;
}

const CURRENCY: Record<string, string> = { USD: 'USD', EUR: 'EUR', GBP: 'GBP' };

// 300 → "$300", 12.5 → "$12.50", 20 + PERCENT → "20%", 30 + DAYS → "30 days", 5000 + POINTS → "5,000 points".
// Null when there is no usable amount. Never joins a symbol and a number by hand.
export function formatAmount(amount: unknown, unit?: string | null): string | null {
  if (amount === null || amount === undefined || amount === '') return null;
  const number = Number(amount);
  if (!Number.isFinite(number) || number < 0) return null;
  const whole = Number.isInteger(number);
  const plain = formatDecimal(number, whole);
  if (unit && CURRENCY[unit]) return formatCurrency(number, CURRENCY[unit], whole);
  if (unit === 'PERCENT') return `${plain}%`;
  if (unit === 'DAYS') return `${plain} ${number === 1 ? 'day' : 'days'}`;
  if (unit === 'POINTS') return `${plain} ${number === 1 ? 'point' : 'points'}`;
  return plain;
}

// "Signup bonus: $300 after $500 spending within 90 days". Null when there is neither a type
// nor an amount: a condition alone is not a reward, and the caller shows the old text then.
export function rewardLine(item: RewardFields): string | null {
  const type = labelOf(REWARD_TYPES, item.reward_type);
  const amount = formatAmount(item.reward_amount, item.reward_unit);
  const condition = item.main_condition?.trim() || null;
  if (!type && !amount) return null;

  const head = type && amount ? `${type}: ${amount}` : type ?? (amount as string);
  return condition ? `${head} ${condition}` : head;
}

export interface RewardText {
  // what to show as the reward, structured if there is one, else the old text
  text: string | null;
  structured: boolean;
}

export function rewardText(item: RewardFields): RewardText {
  const line = rewardLine(item);
  if (line) return { text: line, structured: true };
  return { text: item.payout_amount?.trim() || null, structured: false };
}

// ---------------------------------------------------------------- regions

export function regionCodes(item: Pick<RewardFields, 'eligible_regions' | 'country'>): string[] {
  const fromNew = listOf(item.eligible_regions);
  if (fromNew.length > 0) return fromNew;
  const old = item.country;
  return Array.isArray(old) ? old.filter(Boolean) : listOf(old);
}

export const isGlobal = (codes: string[]) => codes.length === 0 || codes.includes(GLOBAL);

// "Global", "US", "US, CA, GB" or "5 countries"; names come from the caller (it has the country list)
export function regionLabel(codes: string[], nameOf: (code: string) => string = (code) => code): string {
  if (isGlobal(codes)) return 'Global';
  if (codes.length <= 3) return codes.map(nameOf).join(', ');
  return `${codes.length} countries`;
}

// ---------------------------------------------------------------- chips and facts

export interface Chip {
  key: 'type' | 'payment' | 'region';
  text: string;
}

// Up to three small chips for a card: reward type, payment methods, region
export function itemChips(item: RewardFields, nameOf?: (code: string) => string): Chip[] {
  const chips: Chip[] = [];
  const type = labelOf(REWARD_TYPES, item.reward_type);
  if (type) chips.push({ key: 'type', text: type });

  const payments = labelsOf(PAYMENT_METHODS, item.payment_methods);
  if (payments.length > 0) chips.push({ key: 'payment', text: payments.length > 1 ? `${payments[0]} +${payments.length - 1}` : payments[0] });

  const codes = regionCodes(item);
  if (codes.length > 0 || item.eligible_regions) chips.push({ key: 'region', text: regionLabel(codes, nameOf) });
  return chips.slice(0, 3);
}

export interface Fact {
  label: string;
  value: string;
}

// The rows of the summary box on an item page; only those that have a value
export function itemFacts(item: RewardFields & { cost_note?: string | null }, nameOf?: (code: string) => string): Fact[] {
  const facts: Fact[] = [];
  const add = (label: string, value: string | null | undefined) => value && facts.push({ label, value });
  add('Who can get it', labelOf(AUDIENCES, item.audience));
  if (item.eligible_regions) add('Where', regionLabel(regionCodes(item), nameOf));
  const payments = labelsOf(PAYMENT_METHODS, item.payment_methods);
  add('Payment methods', payments.join(', '));
  const delivery = labelsOf(REWARD_DELIVERY, item.reward_delivery);
  add('Reward arrives as', delivery.join(', '));
  add('Cost note', item.cost_note);
  return facts;
}
