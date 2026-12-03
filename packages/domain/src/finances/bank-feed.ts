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
  createdAt: string;
};

export type BankFeedAccount = {
  id: string;
  feedId: string;
  accountId: string;
  displayName: string;
  providerName: string | null;
  maskedNumber: string | null;
  productCategory: string | null;
  enabled: boolean;
};

export type BankFeedTxnStatus = 'new' | 'imported' | 'dismissed';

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
 * Map an OpenFeed transaction into an inbox row. Pending txns are skipped: their ids
 * change when they post, so importing them would create duplicates.
 */
export function mapOpenFeedTxn(txn: OpenFeedTransaction): MappedFeedTxn | null {
  if (!txn.transactionId || !txn.accountId) return null;
  if (txn.status && txn.status.toUpperCase() === 'PENDING') return null;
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
  };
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
