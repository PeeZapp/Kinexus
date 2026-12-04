export type FinanceAccountClass = 'asset' | 'liability';

export const ASSET_KINDS = [
  'cash',
  'bank',
  'investment',
  'super',
  'property',
  'vehicle',
  'other_asset',
] as const;

export const LIABILITY_KINDS = ['credit', 'loan', 'mortgage', 'other_liability'] as const;

export type FinanceAssetKind = (typeof ASSET_KINDS)[number];
export type FinanceLiabilityKind = (typeof LIABILITY_KINDS)[number];
export type FinanceAccountKind = FinanceAssetKind | FinanceLiabilityKind;

export type FinanceAccount = {
  id: string;
  householdId: string;
  createdBy: string | null;
  name: string;
  kind: FinanceAccountKind;
  institution: string | null;
  value: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FinanceBudgetLineKind = 'income' | 'expense';

export const BUDGET_CADENCES = ['monthly', 'bimonthly', 'quarterly', 'half_yearly', 'yearly'] as const;
export type FinanceBudgetLineCadence = (typeof BUDGET_CADENCES)[number];

/**
 * How often a line repeats by date rather than by calendar month: pay cycles for income,
 * and weekly/fortnightly bills. When set, `planned` is the amount each time.
 */
export const REPEAT_CYCLES = ['weekly', 'fortnightly', 'four_weekly', 'semi_monthly', 'monthly'] as const;
export type RepeatCycle = (typeof REPEAT_CYCLES)[number];

export type FinanceBudget = {
  id: string;
  householdId: string;
  notes: string | null;
  setupCompletedAt: string | null;
  /** First day real budget tracking counts from. History before it is only for learning. */
  trackingStartDate?: string | null;
  /** Guided-setup screen to resume on; null when setup isn't in progress. */
  setupStep?: string | null;
  /** Guided-setup answers saved between sessions. */
  setupState?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type FinanceBudgetLine = {
  id: string;
  householdId: string;
  budgetId: string;
  kind: FinanceBudgetLineKind;
  name: string;
  planned: number;
  spent: number;
  position: number;
  cadence: FinanceBudgetLineCadence;
  anchorMonth: number;
  parentId: string | null;
  autoApply: boolean;
  autoAppliedMonth: string | null;
  captureSurplus: boolean;
  /** Date-based repeat (pay cycle / weekly bill). Null = the calendar `cadence` applies. */
  repeatCycle?: RepeatCycle | null;
  /** A known date it happens on (e.g. next payday); other dates step from it. */
  repeatAnchorDate?: string | null;
  /** Direct debit whose amount changes each time (power, water): never auto-posted at the planned amount. */
  amountVaries?: boolean;
  /** A regular bill (listed under Edit budget › Bills), paid by direct debit or by hand. */
  isBill?: boolean;
};

export type FinanceBudgetMerchantRule = {
  id: string;
  householdId: string;
  budgetId: string;
  merchantKey: string;
  action: 'assign' | 'ignore';
  lineId: string | null;
};

export const BUDGET_TXN_SOURCES = ['manual', 'import', 'auto'] as const;
export type FinanceBudgetTxnSource = (typeof BUDGET_TXN_SOURCES)[number];

export type FinanceBudgetTxn = {
  id: string;
  householdId: string;
  budgetId: string;
  lineId: string | null;
  date: string;
  description: string;
  merchantKey: string;
  amount: number;
  ignored: boolean;
  source?: FinanceBudgetTxnSource;
  createdBy?: string | null;
};

export type FinanceGroupKind = FinanceAccountKind | 'shares' | 'crypto' | 'metals' | 'collectibles';

export type FinanceKindGroup = {
  kind: FinanceGroupKind;
  class: FinanceAccountClass;
  label: string;
  total: number;
  accounts: FinanceAccount[];
};

export type FinanceHolderKind = 'hin' | 'srn';

export type FinanceSharePortfolio = {
  id: string;
  householdId: string;
  createdBy: string | null;
  name: string;
  broker: string | null;
  holderKind: FinanceHolderKind | null;
  holderId: string | null;
  postcode: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FinanceShareHolding = {
  id: string;
  householdId: string;
  portfolioId: string;
  symbol: string;
  name: string | null;
  units: number;
  costPerUnit: number | null;
  lastPrice: number | null;
  pricedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FinanceShareQuote = {
  symbol: string;
  price: number;
  currency: string;
  name: string | null;
};

export type FinanceCryptoHolding = {
  id: string;
  householdId: string;
  symbol: string;
  name: string | null;
  units: number;
  costPerUnit: number | null;
  lastPrice: number | null;
  pricedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FinanceCryptoQuote = {
  symbol: string;
  price: number;
  currency: string;
  name: string | null;
};

export const METAL_KINDS = ['gold', 'silver', 'platinum', 'palladium'] as const;
export const METAL_UNITS = ['oz', 'g', 'kg'] as const;
export type MetalKind = (typeof METAL_KINDS)[number];
export type MetalUnit = (typeof METAL_UNITS)[number];

export type FinanceMetalHolding = {
  id: string;
  householdId: string;
  createdBy: string | null;
  metal: MetalKind;
  name: string | null;
  weight: number;
  unit: MetalUnit;
  /** How many of this piece you hold. Weight is for one of them. */
  quantity: number;
  costPerUnit: number | null;
  /** Percent above spot. 10 values coins at 10% over the spot quote. */
  premiumPercent: number;
  /** Household-currency spot per troy ounce. */
  lastPrice: number | null;
  pricedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FinanceMetalQuote = {
  metal: MetalKind;
  /** Household-currency spot per troy ounce. */
  price: number;
  currency: string;
  name: string | null;
};

export type FinancePortfolioTotals = {
  marketValue: number;
  cost: number;
  gain: number;
  pricedCount: number;
  unpricedCount: number;
};

export type FinanceNetWorth = {
  assets: number;
  liabilities: number;
  netWorth: number;
  groups: FinanceKindGroup[];
};

export type FinanceBudgetTotals = {
  incomePlanned: number;
  incomeSpent: number;
  expensePlanned: number;
  expenseSpent: number;
  leftoverPlanned: number;
  leftoverActual: number;
  expenseProgress: number;
};

export const COLLECTIBLE_KINDS = [
  'lego',
  'minifig',
  'trading_card',
  'video_game',
  'comic',
  'funko',
  'coin',
  'vinyl',
  'sneaker',
  'watch',
  'other',
] as const;
export const COLLECTIBLE_CONDITIONS = ['new', 'used'] as const;
export const COLLECTIBLE_SOURCES = ['brickeconomy', 'brickset', 'pricecharting', 'discogs', 'stockx', 'chrono24', 'manual'] as const;

export type CollectibleKind = (typeof COLLECTIBLE_KINDS)[number];
export type CollectibleCondition = (typeof COLLECTIBLE_CONDITIONS)[number];
export type CollectibleSource = (typeof COLLECTIBLE_SOURCES)[number];

export type FinanceCollectible = {
  id: string;
  householdId: string;
  createdBy: string | null;
  name: string;
  kind: CollectibleKind;
  condition: CollectibleCondition;
  quantity: number;
  catalogId: string | null;
  source: CollectibleSource;
  sourceUrl: string | null;
  imageUrl: string | null;
  purchasedValue: number | null;
  marketValue: number;
  notes: string | null;
  valuedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CollectibleSearchHit = {
  kind: CollectibleKind;
  source: CollectibleSource;
  catalogId: string;
  name: string;
  subtitle: string | null;
  imageUrl: string | null;
  sourceUrl: string;
  currency: string;
  valueNew: number | null;
  valueUsed: number | null;
  retailValue: number | null;
};

export type CollectibleKindGroup = {
  kind: CollectibleKind;
  label: string;
  total: number;
  items: FinanceCollectible[];
};
