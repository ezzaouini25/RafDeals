// The columns of docs/migrations/2026-12-reward-payment-fields.sql. Everything that uses them
// asks here first, so the site works the same before the migration has been run (as with
// lib/item-fields.ts). The checks of what a form sends are here too.

import { GUIDE_FIELDS } from './item-guide';
import {
  AUDIENCES, PAYMENT_METHODS, REWARD_DELIVERY, REWARD_TYPES, REWARD_UNITS,
  checkAmount, checkChoice, checkCondition, checkList, checkPromoCode, checkRegions,
} from './offer-vocab';

export type RewardTable = 'offers' | 'deals';

export const REWARD_FIELDS = [
  'reward_type', 'reward_amount', 'reward_unit', 'main_condition',
  'audience', 'eligible_regions', 'payment_methods', 'reward_delivery',
] as const;
export type RewardField = (typeof REWARD_FIELDS)[number] | 'promo_code';

// What a card, a filter and a search result need (the page of one item reads every column)
export const CARD_REWARD_FIELDS = [
  'reward_type', 'reward_amount', 'reward_unit', 'main_condition', 'audience', 'eligible_regions', 'payment_methods',
] as const;

// Deals have one column more
export const fieldsOf = (table: RewardTable): readonly RewardField[] =>
  table === 'deals' ? [...REWARD_FIELDS, 'promo_code'] : REWARD_FIELDS;

interface Db {
  execute(sql: string, params?: string[]): Promise<unknown>;
}

// One answer per server instance: the new columns each table has
let found: Promise<Map<string, Set<string>>> | null = null;

async function columnsOfTables(db: Db): Promise<Map<string, Set<string>>> {
  const names = [...fieldsOf('deals'), ...GUIDE_FIELDS];
  const [rows] = (await db.execute(
    `SELECT TABLE_NAME AS table_name, COLUMN_NAME AS column_name FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('offers', 'deals')
       AND COLUMN_NAME IN (${names.map(() => '?').join(', ')})`,
    [...names],
  )) as [Array<{ table_name?: string; column_name?: string }>];
  const have = new Map<string, Set<string>>();
  for (const row of rows) {
    const table = String(row.table_name ?? '').toLowerCase();
    if (!have.has(table)) have.set(table, new Set());
    have.get(table)!.add(String(row.column_name ?? '').toLowerCase());
  }
  return have;
}

// Whether the table has every one of these columns. Not remembered when the check fails: the
// next request asks again, and until then the site behaves as without the columns.
async function hasColumns(db: Db, table: RewardTable, names: readonly string[]): Promise<boolean> {
  try {
    found ??= columnsOfTables(db);
    const have = (await found).get(table);
    return names.every((name) => have?.has(name));
  } catch (error) {
    found = null;
    console.warn('Could not check the reward columns:', (error as { code?: string }).code ?? 'query failed');
    return false;
  }
}

export const hasRewardFields = (db: Db, table: RewardTable) => hasColumns(db, table, fieldsOf(table));

// The optional "How it works" and FAQ columns (lib/item-guide.ts)
export const hasGuideFields = (db: Db, table: RewardTable) => hasColumns(db, table, GUIDE_FIELDS);

// For tests: forget the answer of this server instance
export function forgetRewardFields() {
  found = null;
}

// Reads the reward fields that a form sent. A field that was not sent is left out; an empty one
// is NULL. Anything outside the fixed vocabulary is an error. Never accepts markup.
export function readRewardFields(
  form: { get(name: string): unknown },
  table: RewardTable,
): { error: string } | { error?: undefined; values: [RewardField, string | null][] } {
  const values: [RewardField, string | null][] = [];
  const sent = (name: RewardField) => {
    const raw = form.get(name);
    return raw === null || raw === undefined || typeof raw !== 'string' ? null : raw.replace(/\r\n/g, '\n').trim();
  };

  const run: Record<RewardField, (text: string) => ReturnType<typeof checkAmount>> = {
    reward_type: (text) => checkChoice(text, REWARD_TYPES, 'Reward type'),
    reward_amount: checkAmount,
    reward_unit: (text) => checkChoice(text, REWARD_UNITS, 'Reward unit'),
    main_condition: checkCondition,
    audience: (text) => checkChoice(text, AUDIENCES, 'Audience'),
    eligible_regions: checkRegions,
    payment_methods: (text) => checkList(text, PAYMENT_METHODS, 'Payment methods'),
    reward_delivery: (text) => checkList(text, REWARD_DELIVERY, 'Reward delivery'),
    promo_code: checkPromoCode,
  };

  for (const name of fieldsOf(table)) {
    const text = sent(name);
    if (text === null) {
      if (form.get(name) !== null && form.get(name) !== undefined) return { error: `${name} must be text` };
      continue;
    }
    const checked = run[name](text);
    if (!checked.ok) return { error: checked.error };
    values.push([name, checked.value]);
  }

  // A unit and an amount belong together
  const map = new Map(values);
  if (map.get('reward_unit') && map.has('reward_amount') && map.get('reward_amount') === null) {
    return { error: 'Reward unit needs a reward amount' };
  }
  if (map.get('reward_unit') === 'PERCENT' && Number(map.get('reward_amount')) > 100) {
    return { error: 'A percent reward cannot be more than 100' };
  }
  return { values };
}

// The values of a form as they will be stored, for the admin screens to show a headline preview
export const emptyReward = (): Record<RewardField, string> =>
  Object.fromEntries([...fieldsOf('deals')].map((name) => [name, ''])) as Record<RewardField, string>;
