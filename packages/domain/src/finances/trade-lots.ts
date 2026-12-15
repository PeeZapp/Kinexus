import type { FinanceTradeJournalEntry, TradeLotMatch } from './investments';

const EPS = 1e-9;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** Trades of the same holding share a key: symbol, else the linked idea. */
export function tradeKey(entry: Pick<FinanceTradeJournalEntry, 'symbol' | 'itemId'>): string {
  return (entry.symbol ?? entry.itemId ?? '').toUpperCase();
}

export function parseLotMatches(raw: unknown): TradeLotMatch[] | null {
  if (!Array.isArray(raw)) return null;
  const out: TradeLotMatch[] = [];
  for (const part of raw) {
    if (!part || typeof part !== 'object') continue;
    const { buyId, qty } = part as { buyId?: unknown; qty?: unknown };
    const n = typeof qty === 'number' ? qty : typeof qty === 'string' ? Number(qty) : NaN;
    if (typeof buyId === 'string' && buyId && Number.isFinite(n) && n > 0) out.push({ buyId, qty: n });
  }
  return out;
}

export type TradeParcel = {
  sellId: string;
  buyId: string;
  key: string;
  symbol: string | null;
  itemId: string | null;
  qty: number;
  boughtOn: string;
  soldOn: string;
  /** Purchase price plus the buy's fees, shared across its quantity. */
  costBase: number;
  /** Sale price less the sell's fees, shared across its quantity. */
  proceeds: number;
  gain: number;
  daysHeld: number;
  /** Held more than 12 months (excluding buy and sell days). */
  discountEligible: boolean;
  /** True when the user chose this buy; false when matched first-in-first-out. */
  picked: boolean;
};

export type OpenLot = {
  buy: FinanceTradeJournalEntry;
  key: string;
  remaining: number;
  /** Cost per unit including the buy's fees. */
  unitCost: number;
};

export type LotAllocation = {
  parcels: TradeParcel[];
  openLots: OpenLot[];
  /** Sell quantity with no buy to match (e.g. buys never logged). */
  unmatched: { sellId: string; qty: number }[];
};

function chronological(a: FinanceTradeJournalEntry, b: FinanceTradeJournalEntry): number {
  return a.tradedOn.localeCompare(b.tradedOn) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

function dayNumber(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}

/** Australian CGT discount test: sold after the first anniversary of the purchase date. */
export function heldOverTwelveMonths(boughtOn: string, soldOn: string): boolean {
  const [y, rest] = [boughtOn.slice(0, 4), boughtOn.slice(4)];
  const anniversary = `${Number(y) + 1}${rest}`;
  return soldOn > anniversary;
}

/**
 * Matches every sell to buy parcels: picked matches first, then first-in-first-out
 * for whatever a sell left unpicked. Only buys on or before the sell date qualify.
 */
export function allocateTradeLots(entries: readonly FinanceTradeJournalEntry[]): LotAllocation {
  const sorted = [...entries].filter((entry) => tradeKey(entry)).sort(chronological);
  const buys = sorted.filter((entry) => entry.side === 'buy');
  const sells = sorted.filter((entry) => entry.side === 'sell');
  const buyById = new Map(buys.map((buy) => [buy.id, buy]));
  const remaining = new Map(buys.map((buy) => [buy.id, buy.qty]));
  const sellLeft = new Map(sells.map((sell) => [sell.id, sell.qty]));
  const buysByKey = new Map<string, FinanceTradeJournalEntry[]>();
  for (const buy of buys) {
    const key = tradeKey(buy);
    buysByKey.set(key, [...(buysByKey.get(key) ?? []), buy]);
  }

  const parcels: TradeParcel[] = [];

  function take(sell: FinanceTradeJournalEntry, buy: FinanceTradeJournalEntry, wanted: number, picked: boolean) {
    const qty = Math.min(wanted, remaining.get(buy.id) ?? 0, sellLeft.get(sell.id) ?? 0);
    if (qty <= EPS) return;
    remaining.set(buy.id, (remaining.get(buy.id) ?? 0) - qty);
    sellLeft.set(sell.id, (sellLeft.get(sell.id) ?? 0) - qty);
    const costBase = qty * (buy.price + buy.fees / buy.qty);
    const proceeds = qty * (sell.price - sell.fees / sell.qty);
    parcels.push({
      sellId: sell.id,
      buyId: buy.id,
      key: tradeKey(sell),
      symbol: sell.symbol ?? buy.symbol,
      itemId: sell.itemId ?? buy.itemId,
      qty: round6(qty),
      boughtOn: buy.tradedOn,
      soldOn: sell.tradedOn,
      costBase: round2(costBase),
      proceeds: round2(proceeds),
      gain: round2(proceeds - costBase),
      daysHeld: dayNumber(sell.tradedOn) - dayNumber(buy.tradedOn),
      discountEligible: heldOverTwelveMonths(buy.tradedOn, sell.tradedOn),
      picked,
    });
  }

  for (const sell of sells) {
    for (const match of sell.lotMatches ?? []) {
      const buy = buyById.get(match.buyId);
      if (!buy || tradeKey(buy) !== tradeKey(sell) || buy.tradedOn > sell.tradedOn) continue;
      take(sell, buy, match.qty, true);
    }
  }
  for (const sell of sells) {
    for (const buy of buysByKey.get(tradeKey(sell)) ?? []) {
      if ((sellLeft.get(sell.id) ?? 0) <= EPS) break;
      if (buy.tradedOn > sell.tradedOn) break;
      take(sell, buy, sellLeft.get(sell.id) ?? 0, false);
    }
  }

  const openLots: OpenLot[] = buys
    .filter((buy) => (remaining.get(buy.id) ?? 0) > EPS)
    .map((buy) => ({
      buy,
      key: tradeKey(buy),
      remaining: round6(remaining.get(buy.id) ?? 0),
      unitCost: buy.price + buy.fees / buy.qty,
    }));
  const unmatched = sells
    .filter((sell) => (sellLeft.get(sell.id) ?? 0) > EPS)
    .map((sell) => ({ sellId: sell.id, qty: round6(sellLeft.get(sell.id) ?? 0) }));

  parcels.sort((a, b) => a.soldOn.localeCompare(b.soldOn) || a.boughtOn.localeCompare(b.boughtOn));
  return { parcels, openLots, unmatched };
}

/** Spreads a sell quantity across the chosen lots, oldest first. Throws if they hold too little. */
export function buildLotMatches(lots: readonly OpenLot[], qty: number): TradeLotMatch[] {
  const ordered = [...lots].sort((a, b) => chronological(a.buy, b.buy));
  const matches: TradeLotMatch[] = [];
  let left = qty;
  for (const lot of ordered) {
    if (left <= EPS) break;
    const take = Math.min(lot.remaining, left);
    matches.push({ buyId: lot.buy.id, qty: round6(take) });
    left -= take;
  }
  if (left > EPS) throw new Error('Quantity is more than the chosen parcels hold');
  return matches;
}

/** Buys that a sell has picked; deleting them would orphan the match. */
export function pickedBuyIds(entries: readonly FinanceTradeJournalEntry[]): Set<string> {
  const ids = new Set<string>();
  for (const entry of entries) for (const match of entry.lotMatches ?? []) ids.add(match.buyId);
  return ids;
}

/** Australian financial year that a date falls in, as its starting calendar year (Jul–Jun). */
export function financialYearOf(iso: string): number {
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  return month >= 7 ? year : year - 1;
}

export function financialYearLabel(fyStart: number): string {
  return `${fyStart}–${String((fyStart + 1) % 100).padStart(2, '0')}`;
}

export type CgtReport = {
  fyStart: number;
  from: string;
  to: string;
  parcels: TradeParcel[];
  proceeds: number;
  costBase: number;
  /** Gains on parcels held 12 months or less. */
  shortGains: number;
  /** Gains on parcels held more than 12 months. */
  longGains: number;
  losses: number;
  priorLosses: number;
  discountRate: number;
  discount: number;
  netCapitalGain: number;
  lossCarriedForward: number;
};

/**
 * Capital gains for one financial year. Losses (this year, then carried in) offset
 * non-discount gains first, then discount gains; the discount applies to what is left.
 */
export function cgtReport(
  entries: readonly FinanceTradeJournalEntry[],
  fyStart: number,
  opts: { priorLosses?: number; discountRate?: number } = {},
): CgtReport {
  const from = `${fyStart}-07-01`;
  const to = `${fyStart + 1}-06-30`;
  const discountRate = opts.discountRate ?? 0.5;
  const priorLosses = Math.max(0, opts.priorLosses ?? 0);
  const parcels = allocateTradeLots(entries).parcels.filter((p) => p.soldOn >= from && p.soldOn <= to);

  let shortGains = 0;
  let longGains = 0;
  let losses = 0;
  let proceeds = 0;
  let costBase = 0;
  for (const parcel of parcels) {
    proceeds += parcel.proceeds;
    costBase += parcel.costBase;
    if (parcel.gain < 0) losses += -parcel.gain;
    else if (parcel.discountEligible) longGains += parcel.gain;
    else shortGains += parcel.gain;
  }

  let available = losses + priorLosses;
  const offShort = Math.min(shortGains, available);
  available -= offShort;
  const offLong = Math.min(longGains, available);
  available -= offLong;
  const discount = (longGains - offLong) * discountRate;
  const net = shortGains - offShort + (longGains - offLong) - discount;

  return {
    fyStart,
    from,
    to,
    parcels,
    proceeds: round2(proceeds),
    costBase: round2(costBase),
    shortGains: round2(shortGains),
    longGains: round2(longGains),
    losses: round2(losses),
    priorLosses: round2(priorLosses),
    discountRate,
    discount: round2(discount),
    netCapitalGain: round2(net),
    lossCarriedForward: round2(available),
  };
}
