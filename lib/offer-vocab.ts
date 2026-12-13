// The fixed words of the reward, audience, payment and delivery fields of offers and deals
// (docs/migrations/2026-12-reward-payment-fields.sql). No database here, so the admin forms,
// the public pages and the server routes all use the same lists and the same checks.

export interface Choice {
  value: string;
  label: string;
}

export const REWARD_TYPES: Choice[] = [
  { value: 'signup_bonus', label: 'Signup bonus' },
  { value: 'cashback', label: 'Cashback' },
  { value: 'discount', label: 'Discount' },
  { value: 'free_trial', label: 'Free trial' },
  { value: 'referral_reward', label: 'Referral reward' },
  { value: 'coupon_code', label: 'Coupon code' },
  { value: 'free_shipping', label: 'Free shipping' },
  { value: 'points', label: 'Points' },
  { value: 'other', label: 'Other reward' },
];

export const REWARD_UNITS: Choice[] = [
  { value: 'USD', label: 'US dollars ($)' },
  { value: 'EUR', label: 'Euros (€)' },
  { value: 'GBP', label: 'British pounds (£)' },
  { value: 'PERCENT', label: 'Percent (%)' },
  { value: 'DAYS', label: 'Days' },
  { value: 'POINTS', label: 'Points' },
];

export const AUDIENCES: Choice[] = [
  { value: 'new_customers', label: 'New customers' },
  { value: 'existing_customers', label: 'Existing customers' },
  { value: 'everyone', label: 'Everyone' },
];

export const PAYMENT_METHODS: Choice[] = [
  { value: 'card', label: 'Credit card' },
  { value: 'debit_card', label: 'Debit card' },
  { value: 'paypal', label: 'PayPal' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'direct_debit', label: 'Direct debit' },
  { value: 'apple_pay', label: 'Apple Pay' },
  { value: 'google_pay', label: 'Google Pay' },
  { value: 'gift_card', label: 'Gift card' },
  { value: 'crypto', label: 'Crypto' },
  { value: 'cash', label: 'Cash' },
];

export const REWARD_DELIVERY: Choice[] = [
  { value: 'account_credit', label: 'Account credit' },
  { value: 'statement_credit', label: 'Statement credit' },
  { value: 'bank_deposit', label: 'Bank deposit' },
  { value: 'paypal', label: 'PayPal' },
  { value: 'gift_card', label: 'Gift card' },
  { value: 'points', label: 'Points' },
  { value: 'coupon', label: 'Coupon' },
  { value: 'check', label: 'Check' },
];

export const GLOBAL = 'GLOBAL';
export const MAX_CONDITION = 255;
export const MAX_PROMO_CODE = 40;
const MAX_AMOUNT = 99_999_999.99;

const values = (choices: Choice[]) => choices.map((choice) => choice.value);
const has = (choices: Choice[], value: unknown) => typeof value === 'string' && values(choices).includes(value);

export const isRewardType = (value: unknown) => has(REWARD_TYPES, value);
export const isRewardUnit = (value: unknown) => has(REWARD_UNITS, value);
export const isAudience = (value: unknown) => has(AUDIENCES, value);

export function labelOf(choices: Choice[], value: unknown): string | null {
  return choices.find((choice) => choice.value === value)?.label ?? null;
}

// A stored comma list as an array of its words (no check, for showing)
export function listOf(text: unknown): string[] {
  if (typeof text !== 'string') return [];
  return text.split(',').map((part) => part.trim()).filter(Boolean);
}

// The labels of the known words of a stored list; unknown words are left out
export const labelsOf = (choices: Choice[], text: unknown): string[] =>
  listOf(text).flatMap((word) => labelOf(choices, word) ?? []);

const hasMarkup = (text: string) => /[<>]/.test(text);

// ---------------------------------------------------------------- checks of what a form sends

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };
const bad = (error: string): { ok: false; error: string } => ({ ok: false, error });

// A list from the fixed vocabulary, as stored: words joined by a comma, no duplicates, in the order
// of the vocabulary. Empty is allowed and stored as null.
export function checkList(text: string, choices: Choice[], name: string): Checked<string | null> {
  const wanted = text.split(',').map((part) => part.trim()).filter(Boolean);
  const unknown = wanted.filter((word) => !has(choices, word));
  if (unknown.length > 0) return bad(`${name} has a value that is not allowed`);
  const kept = values(choices).filter((word) => wanted.includes(word));
  return { ok: true, value: kept.length > 0 ? kept.join(',') : null };
}

export function checkChoice(text: string, choices: Choice[], name: string): Checked<string | null> {
  if (text === '') return { ok: true, value: null };
  return has(choices, text) ? { ok: true, value: text } : bad(`${name} is not one of the allowed choices`);
}

// Country codes (two capital letters) or GLOBAL on its own
export function checkRegions(text: string): Checked<string | null> {
  const wanted = [...new Set(text.split(',').map((part) => part.trim().toUpperCase()).filter(Boolean))];
  if (wanted.length === 0) return { ok: true, value: null };
  if (wanted.length > 300) return bad('Regions has too many entries');
  if (wanted.includes(GLOBAL)) {
    return wanted.length === 1 ? { ok: true, value: GLOBAL } : bad('Regions: GLOBAL cannot be combined with countries');
  }
  if (wanted.some((code) => !/^[A-Z]{2}$/.test(code))) return bad('Regions must be two-letter country codes or GLOBAL');
  return { ok: true, value: wanted.join(',') };
}

export function checkAmount(text: string): Checked<string | null> {
  if (text === '') return { ok: true, value: null };
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(text)) return bad('Reward amount must be a number such as 300 or 12.50');
  return Number(text) <= MAX_AMOUNT ? { ok: true, value: text } : bad('Reward amount is too large');
}

export function checkCondition(text: string): Checked<string | null> {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean === '') return { ok: true, value: null };
  if (hasMarkup(clean)) return bad('Main condition cannot contain < or >');
  return clean.length <= MAX_CONDITION ? { ok: true, value: clean } : bad(`Main condition is too long (${MAX_CONDITION} characters at most)`);
}

export function checkPromoCode(text: string): Checked<string | null> {
  const clean = text.trim();
  if (clean === '') return { ok: true, value: null };
  return /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(clean) && clean.length <= MAX_PROMO_CODE
    ? { ok: true, value: clean }
    : bad(`Promo code can use letters, numbers, - and _ only (${MAX_PROMO_CODE} characters at most)`);
}
