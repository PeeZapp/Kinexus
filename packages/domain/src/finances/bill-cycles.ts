/**
 * Usual billing cycles for household bills, by bill type and (in Australia) by state.
 * Used when history is too short to see a bill repeat: one water bill in a year of
 * history doesn't mean water is yearly.
 */

import type { FinanceBudgetLineCadence } from './types';

export type BillType = 'water' | 'power' | 'gas' | 'rates' | 'insurance' | 'rego' | 'internet' | 'mobile';

export const AU_REGIONS = ['WA', 'NSW', 'VIC', 'QLD', 'SA', 'TAS', 'NT', 'ACT'] as const;
export type AuRegion = (typeof AU_REGIONS)[number];

export type BillLocation = { country: 'AU'; region: AuRegion | null } | { country: string | null; region: null };

export type BillCycleSource = 'biller' | 'region' | 'default';

export type BillCycleGuess = {
  cadence: FinanceBudgetLineCadence;
  source: BillCycleSource;
  /** Region the guess is based on (e.g. "WA"), when it is. */
  region: string | null;
};

const TYPE_PATTERNS: [BillType, RegExp][] = [
  ['water', /\b(water corp|water corporation|sydney water|hunter water|yarra valley water|south east water|greater western water|barwon water|sa water|unitywater|urban utilities|taswater|icon water|power and water|water)\b/],
  ['gas', /\b(origin gas|kleenheat|gas bill|gas)\b/],
  ['power', /\b(synergy|agl|energyaustralia|alinta|red energy|powershop|ergon|horizon power|jacana|electricity|energy)\b/],
  ['rates', /\b(city of|shire of|council|rates)\b/],
  ['rego', /\b(transport wa|vehicle registration|rego|service nsw|vicroads|tmr|dpti)\b/],
  ['internet', /\b(tpg|aussie broadband|superloop|iinet|nbn|internet)\b/],
  ['mobile', /\b(telstra|optus|vodafone|belong|boost mobile|amaysim|felix)\b/],
  ['insurance', /\b(insurance|medibank|bupa|hcf|nib|ahm|hbf|gmhba|aami|youi|nrma|racv|racq|rac insurance|allianz|suncorp|budget direct)\b/],
];

/** Which kind of bill a payee is, from its name. Null when it isn't a known bill type. */
export function billTypeOf(text: string): BillType | null {
  const haystack = ` ${text.trim().toLowerCase()} `;
  for (const [type, pattern] of TYPE_PATTERNS) if (pattern.test(haystack)) return type;
  return null;
}

/** Specific billers whose cycle is known regardless of where the household is. */
const BILLER_CYCLES: { pattern: RegExp; type: BillType; cadence: FinanceBudgetLineCadence; region: AuRegion | null }[] = [
  // Health cover is almost always a monthly (or fortnightly) direct debit.
  { pattern: /\b(medibank|bupa|hcf|nib|ahm|hbf|gmhba|health insurance)\b/, type: 'insurance', cadence: 'monthly', region: null },
  { pattern: /\b(water corp|water corporation)\b/, type: 'water', cadence: 'bimonthly', region: 'WA' },
  { pattern: /\bsynergy\b/, type: 'power', cadence: 'bimonthly', region: 'WA' },
  { pattern: /\bhorizon power\b/, type: 'power', cadence: 'bimonthly', region: 'WA' },
  { pattern: /\bkleenheat\b/, type: 'gas', cadence: 'bimonthly', region: 'WA' },
  { pattern: /\b(sydney water|hunter water)\b/, type: 'water', cadence: 'quarterly', region: 'NSW' },
  { pattern: /\b(yarra valley water|south east water|greater western water|barwon water)\b/, type: 'water', cadence: 'quarterly', region: 'VIC' },
  { pattern: /\b(urban utilities|unitywater)\b/, type: 'water', cadence: 'quarterly', region: 'QLD' },
  { pattern: /\bsa water\b/, type: 'water', cadence: 'quarterly', region: 'SA' },
  { pattern: /\btaswater\b/, type: 'water', cadence: 'quarterly', region: 'TAS' },
  { pattern: /\bicon water\b/, type: 'water', cadence: 'quarterly', region: 'ACT' },
];

/**
 * Usual cycles in Australia. Water and energy are quarterly in most states, every two
 * months in WA (and gas in VIC). Council rates are one notice a year in WA; elsewhere
 * most people pay the quarterly instalments.
 */
const AU_DEFAULTS: Record<BillType, FinanceBudgetLineCadence> = {
  water: 'quarterly',
  power: 'quarterly',
  gas: 'quarterly',
  rates: 'quarterly',
  insurance: 'yearly',
  rego: 'yearly',
  internet: 'monthly',
  mobile: 'monthly',
};

const AU_REGION_CYCLES: Partial<Record<AuRegion, Partial<Record<BillType, FinanceBudgetLineCadence>>>> = {
  WA: { water: 'bimonthly', power: 'bimonthly', gas: 'bimonthly', rates: 'yearly' },
  VIC: { gas: 'bimonthly' },
};

/** Types that don't depend on where you live. */
const UNIVERSAL: Partial<Record<BillType, FinanceBudgetLineCadence>> = {
  insurance: 'yearly',
  rego: 'yearly',
  internet: 'monthly',
  mobile: 'monthly',
};

const TIMEZONE_REGIONS: Record<string, AuRegion> = {
  'australia/perth': 'WA',
  'australia/west': 'WA',
  'australia/sydney': 'NSW',
  'australia/nsw': 'NSW',
  'australia/canberra': 'ACT',
  'australia/act': 'ACT',
  'australia/melbourne': 'VIC',
  'australia/victoria': 'VIC',
  'australia/brisbane': 'QLD',
  'australia/lindeman': 'QLD',
  'australia/queensland': 'QLD',
  'australia/adelaide': 'SA',
  'australia/south': 'SA',
  'australia/hobart': 'TAS',
  'australia/currie': 'TAS',
  'australia/tasmania': 'TAS',
  'australia/darwin': 'NT',
  'australia/north': 'NT',
};

/** Where the household is, from its country and timezone (Australia/Perth → WA). */
export function billLocation(input: { country?: string | null; timezone?: string | null }): BillLocation {
  const tz = (input.timezone ?? '').trim().toLowerCase();
  const region = TIMEZONE_REGIONS[tz] ?? null;
  const country = (input.country ?? '').trim().toUpperCase();
  const inAu = country === 'AU' || country === 'AUS' || country === 'AUSTRALIA' || (!country && region !== null);
  if (inAu) return { country: 'AU', region };
  return { country: country || null, region: null };
}

/**
 * Best guess at how often a bill comes, when history can't show it.
 * Null when the payee isn't a known bill type, or it's outside Australia and the type
 * depends on where you live (the caller can ask AI then).
 */
export function typicalBillCycle(text: string, location: BillLocation): BillCycleGuess | null {
  const haystack = ` ${text.trim().toLowerCase()} `;
  const biller = BILLER_CYCLES.find((item) => item.pattern.test(haystack));
  if (biller) return { cadence: biller.cadence, source: 'biller', region: biller.region };
  const type = billTypeOf(text);
  if (!type) return null;
  if (location.country !== 'AU') {
    const universal = UNIVERSAL[type];
    return universal ? { cadence: universal, source: 'default', region: null } : null;
  }
  const region = location.region;
  const regional = region ? AU_REGION_CYCLES[region]?.[type] : undefined;
  if (regional) return { cadence: regional, source: 'region', region };
  return { cadence: AU_DEFAULTS[type], source: region && !UNIVERSAL[type] ? 'region' : 'default', region: UNIVERSAL[type] ? null : region };
}
