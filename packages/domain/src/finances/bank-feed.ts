import { roundMoney } from '../stash/money';
import { merchantKey, redactBankDescription } from './statement-import';

export const BANK_FEED_STATUSES = ['pending', 'active', 'needs_reauth', 'suspended', 'revoked'] as const;
export type BankFeedStatus = (typeof BANK_FEED_STATUSES)[number];

export type BankFeed = {
  id: string;
  householdId: string;
  budgetId: string;
  connectedBy: string;
  grantId: string | null;
  status: BankFeedStatus;
  statusDetail: string | null;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  /** Date chosen at connect; syncs never fetch earlier than this. */
  syncStartDate: string | null;
  createdAt: string;
};

/** Furthest back a start date / range pull may go (banks rarely share more). */
export const BANK_FEED_MAX_YEARS_BACK = 7;
/** Longest single range pull, in days. */
export const BANK_FEED_MAX_RANGE_DAYS = 2 * 366;

function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isoDayUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Default start for a new connection: the 1st of last month. */
export function defaultBankFeedStartDate(now: Date = new Date()): string {
  return isoDayUtc(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));
}

function earliestAllowed(now: Date): string {
  return isoDayUtc(new Date(Date.UTC(now.getUTCFullYear() - BANK_FEED_MAX_YEARS_BACK, now.getUTCMonth(), now.getUTCDate())));
}

/** Validate a start date chosen at connect. Returns an error message or null. */
export function bankFeedStartDateError(value: unknown, now: Date = new Date()): string | null {
  if (!isIsoDate(value)) return 'Pick a valid start date';
  if (value > isoDayUtc(now)) return 'The start date can’t be in the future';
  if (value < earliestAllowed(now)) return `The start date can’t be more than ${BANK_FEED_MAX_YEARS_BACK} years ago`;
  return null;
}

/** Validate a manual pull range. Returns an error message or null. */
export function bankFeedRangeError(from: unknown, to: unknown, now: Date = new Date()): string | null {
  if (!isIsoDate(from) || !isIsoDate(to)) return 'Pick both a From and a To date';
  if (from > to) return 'The From date must be before the To date';
  if (from > isoDayUtc(now)) return 'The From date can’t be in the future';
  if (from < earliestAllowed(now)) return `The From date can’t be more than ${BANK_FEED_MAX_YEARS_BACK} years ago`;
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (days > BANK_FEED_MAX_RANGE_DAYS) return 'Pick a range of 2 years or less';
  return null;
}

/**
 * Where an automatic sync starts: 10 days before the last sync (to catch late-posting
 * transactions), but never before the chosen start date.
 */
export function bankFeedSyncFrom(input: {
  syncStartDate: string | null;
  lastSyncedAt: string | null;
  now?: Date;
  overlapDays?: number;
}): string {
  const now = input.now ?? new Date();
  const floor = input.syncStartDate ?? defaultBankFeedStartDate(now);
  if (!input.lastSyncedAt) return floor;
  const overlap = (input.overlapDays ?? 10) * 86_400_000;
  const from = isoDayUtc(new Date(Date.parse(input.lastSyncedAt) - overlap));
  return from < floor ? floor : from;
}

/** Most months of history setup may learn from. */
export const BANK_FEED_HISTORY_MAX_MONTHS = 12;

/** Validate setup's "how far back" choice. Returns an error message or null. */
export function bankFeedHistoryMonthsError(months: unknown): string | null {
  const n = typeof months === 'number' ? months : Number(months);
  if (!Number.isInteger(n) || n < 1 || n > BANK_FEED_HISTORY_MAX_MONTHS) {
    return `Pick between 1 and ${BANK_FEED_HISTORY_MAX_MONTHS} months`;
  }
  return null;
}

/** Setup's learning window: from the 1st of the month `months` back, up to today. */
export function bankFeedHistoryRange(months: number, now: Date = new Date()): { from: string; to: string } {
  return {
    from: isoDayUtc(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, 1))),
    to: isoDayUtc(now),
  };
}

/**
 * Where real budget tracking starts for a feed: its chosen start date (or the legacy
 * default). Transactions before it are history: learned from, never in the inbox.
 */
export function bankFeedTrackingFloor(syncStartDate: string | null, now: Date = new Date()): string {
  return syncStartDate ?? defaultBankFeedStartDate(now);
}

/** Status for a row pulled while learning: inbox from the tracking start, history before it. */
export function bankFeedLearnStatus(txnDate: string, trackingFloor: string): 'new' | 'history' {
  return txnDate < trackingFloor ? 'history' : 'new';
}

export function formatBankFeedDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  return date.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export type BankFeedAccount = {
  id: string;
  feedId: string;
  accountId: string;
  displayName: string;
  providerName: string | null;
  maskedNumber: string | null;
  productCategory: string | null;
  /** Include this account’s transactions in Budget. */
  enabled: boolean;
  /** Mirror this account’s balance on Assets (independent of Budget). */
  assetsEnabled: boolean;
  /** Linked Assets row when this feed account is tracked on the books. */
  financeAccountId: string | null;
  balance: number | null;
  balanceUpdatedAt: string | null;
};

/** 'history' = pulled only to learn from during setup; never in the inbox or the budget. */
export type BankFeedTxnStatus = 'new' | 'imported' | 'dismissed' | 'history';

export type BankFeedTxn = {
  id: string;
  feedId: string;
  accountId: string;
  externalId: string;
  date: string;
  description: string;
  merchantKey: string;
  amount: number;
  status: BankFeedTxnStatus;
  /** Card charge the bank hasn't posted yet; swapped for the posted version later. */
  pending: boolean;
};

/** Subset of the OpenFeed `BankingTransaction` schema we read (all optional except ids). */
export type OpenFeedTransaction = {
  transactionId: string;
  accountId: string;
  amount?: string | number | null;
  postedDateTime?: string | null;
  executionDateTime?: string | null;
  valueDateTime?: string | null;
  transactionDate?: string | null;
  valueDate?: string | null;
  description?: string | null;
  merchantName?: string | null;
  billerName?: string | null;
  reference?: string | null;
  status?: string | null;
};

export type MappedFeedTxn = {
  externalId: string;
  accountId: string;
  date: string;
  description: string;
  merchantKey: string;
  amount: number;
  pending: boolean;
  /** Full execution timestamp; the posted version of a pending charge carries the same one. */
  executedAt: string | null;
};

function isoDay(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match ? match[1]! : null;
}

/** First usable calendar date per OpenFeed guidance (posted → execution → legacy → value). */
export function openFeedTxnDate(txn: OpenFeedTransaction): string | null {
  return (
    isoDay(txn.postedDateTime) ??
    isoDay(txn.executionDateTime) ??
    isoDay(txn.transactionDate) ??
    isoDay(txn.valueDateTime) ??
    isoDay(txn.valueDate)
  );
}

/**
 * Map an OpenFeed transaction into an inbox row. Pending txns are kept (flagged): their ids
 * change when they post, so `reconcilePendingFeedTxns` swaps them for the posted version
 * (same execution time for card auths; amount + nearby date for direct debits).
 */
export function mapOpenFeedTxn(txn: OpenFeedTransaction): MappedFeedTxn | null {
  if (!txn.transactionId || !txn.accountId) return null;
  const pending = (txn.status ?? '').toUpperCase() === 'PENDING';
  const date = openFeedTxnDate(txn);
  if (!date) return null;
  const amount = typeof txn.amount === 'number' ? txn.amount : Number.parseFloat(String(txn.amount ?? ''));
  if (!Number.isFinite(amount) || amount === 0) return null;
  const raw =
    txn.description?.trim() ||
    txn.merchantName?.trim() ||
    txn.billerName?.trim() ||
    txn.reference?.trim() ||
    'Bank transaction';
  const description = redactBankDescription(raw).slice(0, 300);
  const keySource = txn.merchantName?.trim() || txn.billerName?.trim() || raw;
  return {
    externalId: txn.transactionId,
    accountId: txn.accountId,
    date,
    description,
    merchantKey: merchantKey(keySource),
    amount: roundMoney(amount),
    pending,
    executedAt: txn.executionDateTime?.trim() || null,
  };
}

// ---------------------------------------------------------------------------------
// Pending card charges
// ---------------------------------------------------------------------------------

/** A pending row already stored for the account being synced. */
export type StoredPendingTxn = {
  id: string;
  externalId: string;
  accountId: string;
  date: string;
  amount: number;
  executedAt: string | null;
  merchantKey?: string;
};

export type PendingReconcile = {
  /** Rows to store: every posted row, plus pending rows with no posted twin yet. */
  rows: MappedFeedTxn[];
  /** Stored pending rows that have now posted: carry their status over, then remove them. */
  posted: { pendingId: string; externalId: string }[];
  /** Stored pending rows the bank no longer lists and that never posted (e.g. a released hold). */
  vanished: string[];
};

/** Execution times this far apart still count as the same card charge (tips may change amount). */
const PENDING_MATCH_MS = 2 * 60_000;

type PendingMatchInput = {
  accountId: string;
  date: string;
  amount: number;
  executedAt: string | null;
  merchantKey?: string;
};

/**
 * Score how well a pending row matches a posted twin (lower is better). Card auths usually
 * share executionDateTime; direct debits often do not — fall back to amount + nearby date.
 */
function sameCharge(pending: PendingMatchInput, posted: MappedFeedTxn): number | null {
  if (pending.accountId !== posted.accountId) return null;
  const a = pending.executedAt ? Date.parse(pending.executedAt) : NaN;
  const b = posted.executedAt ? Date.parse(posted.executedAt) : NaN;
  if (Number.isFinite(a) && Number.isFinite(b)) {
    const gap = Math.abs(a - b);
    if (gap <= PENDING_MATCH_MS) {
      // Same moment; amount may differ (tips). Equal amounts rank first.
      return gap + (roundMoney(pending.amount) === roundMoney(posted.amount) ? 0 : PENDING_MATCH_MS + 1);
    }
    // Timestamps diverge (common for BPAY / direct debit): try amount + date below.
  }
  if (roundMoney(pending.amount) !== roundMoney(posted.amount)) return null;
  const days = Math.abs(dayNumber(pending.date) - dayNumber(posted.date));
  if (days > TRANSFER_MATCH_DAYS) return null;
  // When both merchants are known and differ, this is a different charge.
  if (pending.merchantKey && posted.merchantKey && pending.merchantKey !== posted.merchantKey) return null;
  // Rank below timestamp matches so a true same-moment twin still wins.
  return PENDING_MATCH_MS + 1 + days * 86_400_000;
}

/**
 * Match pending card charges to their posted versions. `fetched` is one account's bank
 * response (pending and posted, which can overlap); `stored` is that account's pending rows
 * already saved, limited to the fetched date window.
 */
export function reconcilePendingFeedTxns(fetched: MappedFeedTxn[], stored: StoredPendingTxn[]): PendingReconcile {
  const postedRows = fetched.filter((t) => !t.pending);
  const taken = new Set<string>();
  const claim = (pending: PendingMatchInput): MappedFeedTxn | null => {
    let best: MappedFeedTxn | null = null;
    let bestScore = Infinity;
    for (const posted of postedRows) {
      if (taken.has(posted.externalId)) continue;
      const score = sameCharge(pending, posted);
      if (score !== null && score < bestScore) {
        best = posted;
        bestScore = score;
      }
    }
    if (best) taken.add(best.externalId);
    return best;
  };

  const posted: PendingReconcile['posted'] = [];
  const stillPending = new Set(fetched.filter((t) => t.pending).map((t) => t.externalId));
  const storedIds = new Set(stored.map((s) => s.externalId));
  const vanished: string[] = [];
  const nowPosted = new Set<string>();
  for (const row of [...stored].sort((a, b) => a.date.localeCompare(b.date))) {
    const match = claim(row);
    if (match) {
      posted.push({ pendingId: row.id, externalId: match.externalId });
      nowPosted.add(row.externalId);
    } else if (!stillPending.has(row.externalId)) vanished.push(row.id);
  }

  const rows = postedRows.slice();
  for (const row of fetched) {
    if (!row.pending) continue;
    // Already stored and posted now, or a stale pending copy next to its posted version.
    if (nowPosted.has(row.externalId)) continue;
    if (!storedIds.has(row.externalId) && claim(row)) continue;
    rows.push(row);
  }
  return { rows, posted, vanished };
}

/** "Updated 3h ago" style freshness label for the feed (banking refreshes every ~4h). */
export function bankFeedFreshness(lastSyncedAt: string | null, now: Date = new Date()): string {
  if (!lastSyncedAt) return 'Not synced yet';
  const ms = now.getTime() - Date.parse(lastSyncedAt);
  if (!Number.isFinite(ms) || ms < 0) return 'Updated just now';
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 2) return 'Updated just now';
  if (minutes < 60) return `Updated ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `Updated ${hours}h ago`;
  return `Updated ${Math.floor(hours / 24)}d ago`;
}

export function bankFeedStatusLabel(status: BankFeedStatus): string {
  switch (status) {
    case 'active':
      return 'Connected';
    case 'pending':
      return 'Finishing connection';
    case 'needs_reauth':
      return 'Reconnect needed';
    case 'suspended':
      return 'Paused';
    case 'revoked':
      return 'Sharing stopped';
  }
}

// ---------------------------------------------------------------------------------
// Transfers between your own accounts
// ---------------------------------------------------------------------------------

export type TransferCandidate = Pick<BankFeedTxn, 'id' | 'accountId' | 'date' | 'description' | 'amount'>;

/** Days apart the two sides of a transfer may post. */
export const TRANSFER_MATCH_DAYS = 3;

const CARD_PAYMENT = /payment received|thank you|payment\s*-\s*thank/i;

function dayNumber(iso: string): number {
  return Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
}

/**
 * Inbox rows that are money moving between the household's own connected accounts:
 * - pairs: out of one account and in to another, same amount, within a few days;
 * - credit card repayments: a "payment received" credit on a card account, even when the
 *   paying account isn't connected.
 * Each row is used in at most one pair; the closest dates pair first.
 */
export function ownTransferIds(
  rows: readonly TransferCandidate[],
  cardAccountIds: ReadonlySet<string> = new Set(),
): string[] {
  const out = new Set<string>();
  const outs = rows.filter((row) => row.amount < 0);
  const ins = rows.filter((row) => row.amount > 0);
  const pairs: { a: TransferCandidate; b: TransferCandidate; gap: number }[] = [];
  for (const a of outs) {
    for (const b of ins) {
      if (a.accountId === b.accountId) continue;
      if (Math.round(a.amount * 100) !== -Math.round(b.amount * 100)) continue;
      const gap = Math.abs(dayNumber(a.date) - dayNumber(b.date));
      if (gap <= TRANSFER_MATCH_DAYS) pairs.push({ a, b, gap });
    }
  }
  pairs.sort((x, y) => x.gap - y.gap || x.a.date.localeCompare(y.a.date));
  for (const { a, b } of pairs) {
    if (out.has(a.id) || out.has(b.id)) continue;
    out.add(a.id);
    out.add(b.id);
  }
  for (const row of rows) {
    if (row.amount > 0 && cardAccountIds.has(row.accountId) && CARD_PAYMENT.test(row.description)) out.add(row.id);
  }
  return [...out];
}

/** Card accounts by their OpenFeed product category. */
export function isCardAccount(productCategory: string | null | undefined): boolean {
  return (productCategory ?? '').toUpperCase().includes('CRED');
}

/** Map a shared bank account into an Assets kind (savings/trans → bank, cards → credit). */
export function financeKindForFeedAccount(
  productCategory: string | null | undefined,
): 'bank' | 'credit' {
  return isCardAccount(productCategory) ? 'credit' : 'bank';
}

/** Assets stores positive amounts; liabilities are still positive “what you owe”. */
export function financeValueFromFeedBalance(balance: number): number {
  const n = Number.isFinite(balance) ? balance : 0;
  return Math.round(Math.abs(n) * 100) / 100;
}
