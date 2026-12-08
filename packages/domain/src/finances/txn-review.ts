import { AUTO_CATEGORY_CONFIDENCE, looksLikeExpenseReturn } from './statement-budget';
import type { StatementAssignment } from './statement-budget';
import type { FinanceBudgetLine, FinanceBudgetTxn } from './types';

export type ReviewTxnInput = {
  date: string;
  description: string;
  amount: number;
  merchantKey: string;
  pending?: boolean;
  /** Bank feed inbox row id, when the txn came from a connected bank. */
  sourceId?: string;
};

export type ReviewPrefill =
  | { source: 'none' }
  | { source: 'remembered'; lineId: string }
  | { source: 'ai'; assignment: StatementAssignment; confidence: number }
  | { source: 'ignore' };

export type ExistingTxnMatch = {
  /** Budget txn id when available — used to upgrade a pending auth to the posted charge. */
  id?: string;
  date: string;
  description: string;
  amount: number;
  merchantKey: string;
  lineId: string | null;
  reason: 'merchant' | 'amount';
  /** Existing row looks like a pending auth that this bank row supersedes. */
  pendingTwin?: boolean;
};

export type ReviewTxnRow = ReviewTxnInput & {
  id: string;
  selected: boolean;
  alreadyAdded: boolean;
  /** Same amount nearby in time, but merchant differs — soft warning. */
  possibleDuplicate: boolean;
  matchedExisting: ExistingTxnMatch | null;
  prefill: ReviewPrefill;
  assignment: StatementAssignment | null;
};

export type AiMerchantPrefill = {
  merchantKey: string;
  confidence?: number;
  ignore?: boolean;
  kind?: FinanceBudgetLine['kind'];
  name?: string;
};

export type BuildTxnReviewInput = {
  incoming: readonly ReviewTxnInput[];
  existing: readonly Pick<
    FinanceBudgetTxn,
    'id' | 'date' | 'amount' | 'merchantKey' | 'lineId' | 'ignored' | 'description'
  >[];
  lines: readonly Pick<FinanceBudgetLine, 'id' | 'kind' | 'name'>[];
  aiGuesses?: readonly AiMerchantPrefill[];
};

/** Status / location words that flip between pending auth and posted merchant keys. */
const MERCHANT_MATCH_NOISE = new Set([
  'PENDING',
  'AUTH',
  'HOLD',
  'AUTHORISATION',
  'AUTHORIZATION',
  'HELP',
  'SYDNEY',
  'MELBOURNE',
  'BRISBANE',
  'PERTH',
  'ADELAIDE',
  'AUS',
  'AUSTRALIA',
]);

function merchantCoreTokens(key: string): string[] {
  return key
    .toUpperCase()
    .split(/\s+/)
    .filter((word) => word.length > 1 && !MERCHANT_MATCH_NOISE.has(word) && !/^\d+$/.test(word));
}

/** True when keys are the same charge under different pending/posted wording (UBER EATS PENDING ↔ EATS HELP UBER). */
export function merchantsLikelySame(a: string, b: string): boolean {
  if (a === b) return true;
  const left = new Set(merchantCoreTokens(a));
  const right = new Set(merchantCoreTokens(b));
  if (left.size === 0 || right.size === 0) return false;
  if (left.size === right.size && [...left].every((token) => right.has(token))) return true;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  const smaller = Math.min(left.size, right.size);
  return shared >= 2 && shared >= smaller;
}

export function looksLikePendingBudgetTxn(
  txn: Pick<FinanceBudgetTxn, 'description' | 'merchantKey'>,
): boolean {
  return /\bPENDING\b/i.test(txn.description) || /\bPENDING\b/i.test(txn.merchantKey);
}

function dayOffset(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y!, m! - 1, d!);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function batchKey(txn: Pick<ReviewTxnInput, 'date' | 'amount' | 'description' | 'sourceId'>): string {
  // Bank feed rows have stable ids — two identical coffees on one day are both real.
  if (txn.sourceId) return `src|${txn.sourceId}`;
  return `${txn.date}|${txn.amount}|${txn.description.trim().toLowerCase()}`;
}

/** Collapse exact duplicates within one import batch (same date + amount + description). */
export function collapseBatchDuplicates<T extends ReviewTxnInput>(rows: readonly T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    const key = batchKey(row);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}

function withinDays(a: string, b: string, days: number): boolean {
  if (a === b) return true;
  for (let offset = 1; offset <= days; offset += 1) {
    if (a === dayOffset(b, offset) || a === dayOffset(b, -offset)) return true;
  }
  return false;
}

/** Match an incoming row to an existing budget txn: same amount + merchantKey, date within ±1 day. */
export function matchesExistingTxn(
  incoming: Pick<ReviewTxnInput, 'date' | 'amount' | 'merchantKey'>,
  existing: Pick<FinanceBudgetTxn, 'date' | 'amount' | 'merchantKey'>,
): boolean {
  if (incoming.amount !== existing.amount) return false;
  if (!merchantsLikelySame(incoming.merchantKey, existing.merchantKey)) return false;
  return withinDays(incoming.date, existing.date, 1);
}

function toExistingMatch(
  txn: Pick<FinanceBudgetTxn, 'id' | 'date' | 'amount' | 'merchantKey' | 'lineId' | 'description'>,
  reason: ExistingTxnMatch['reason'],
): ExistingTxnMatch {
  return {
    id: txn.id,
    date: txn.date,
    description: txn.description,
    amount: txn.amount,
    merchantKey: txn.merchantKey,
    lineId: txn.lineId,
    reason,
    pendingTwin: looksLikePendingBudgetTxn(txn),
  };
}

/** Prefer merchant+amount match; fall back to exact amount within ±3 days. */
export function findExistingTxnMatch(
  incoming: Pick<ReviewTxnInput, 'date' | 'amount' | 'merchantKey'>,
  existing: readonly Pick<
    FinanceBudgetTxn,
    'id' | 'date' | 'amount' | 'merchantKey' | 'lineId' | 'ignored' | 'description'
  >[],
): ExistingTxnMatch | null {
  let amountOnly: ExistingTxnMatch | null = null;
  for (const txn of existing) {
    if (txn.ignored) continue;
    if (txn.amount !== incoming.amount) continue;
    if (merchantsLikelySame(incoming.merchantKey, txn.merchantKey) && withinDays(incoming.date, txn.date, 1)) {
      return toExistingMatch(txn, 'merchant');
    }
    if (!amountOnly && withinDays(incoming.date, txn.date, 3)) {
      amountOnly = toExistingMatch(txn, 'amount');
    }
  }
  return amountOnly;
}

export function findRememberedLineId(
  merchantKey: string,
  existing: readonly Pick<FinanceBudgetTxn, 'date' | 'merchantKey' | 'lineId' | 'ignored'>[],
): string | null {
  let best: { date: string; lineId: string } | null = null;
  for (const txn of existing) {
    if (txn.ignored || !txn.lineId) continue;
    if (txn.merchantKey !== merchantKey) continue;
    if (!best || txn.date > best.date) best = { date: txn.date, lineId: txn.lineId };
  }
  return best?.lineId ?? null;
}

export function chooseTxnPrefill(input: {
  merchantKey: string;
  amount?: number;
  description?: string;
  existing: readonly Pick<FinanceBudgetTxn, 'date' | 'merchantKey' | 'lineId' | 'ignored'>[];
  lines: readonly Pick<FinanceBudgetLine, 'id' | 'kind' | 'name'>[];
  aiGuess?: AiMerchantPrefill | null;
}): { prefill: ReviewPrefill; assignment: StatementAssignment | null } {
  const amount = input.amount ?? 0;
  const description = `${input.merchantKey} ${input.description ?? ''}`;
  const expenseReturn = looksLikeExpenseReturn(description, amount);

  const rememberedId = findRememberedLineId(input.merchantKey, input.existing);
  if (rememberedId) {
    const line = input.lines.find((item) => item.id === rememberedId);
    // Don't reuse an income memory for a merchant refund — that would inflate income.
    if (line && !(expenseReturn && line.kind === 'income')) {
      return {
        prefill: { source: 'remembered', lineId: line.id },
        assignment: { kind: line.kind, name: line.name },
      };
    }
  }

  const guess = input.aiGuess;
  const confidence = typeof guess?.confidence === 'number' ? guess.confidence : 0;
  if (guess && confidence >= AUTO_CATEGORY_CONFIDENCE) {
    if (guess.ignore) {
      return { prefill: { source: 'ignore' }, assignment: { ignore: true } };
    }
    if (guess.kind && guess.name?.trim()) {
      // Refunds must stay on expense categories — ignore income suggestions.
      if (expenseReturn && guess.kind === 'income') {
        return { prefill: { source: 'none' }, assignment: null };
      }
      const assignment = { kind: guess.kind, name: guess.name.trim() } as const;
      return {
        prefill: { source: 'ai', assignment, confidence },
        assignment,
      };
    }
  }

  return { prefill: { source: 'none' }, assignment: null };
}

/** Pending + posted twins from the same bank feed sync (matcher missed them). */
function hasPostedFeedTwin(txn: ReviewTxnInput, batch: readonly ReviewTxnInput[]): boolean {
  if (!txn.pending || !txn.sourceId) return false;
  return batch.some(
    (other) =>
      Boolean(other.sourceId) &&
      !other.pending &&
      other.amount === txn.amount &&
      other.merchantKey === txn.merchantKey &&
      withinDays(other.date, txn.date, 3),
  );
}

export function buildTxnReview(input: BuildTxnReviewInput): {
  rows: ReviewTxnRow[];
  alreadyAddedCount: number;
} {
  const unique = collapseBatchDuplicates(input.incoming);
  const guessByMerchant = new Map<string, AiMerchantPrefill>();
  for (const guess of input.aiGuesses ?? []) {
    if (!guess.merchantKey) continue;
    guessByMerchant.set(guess.merchantKey, guess);
  }

  const rows: ReviewTxnRow[] = [];
  let alreadyAddedCount = 0;
  let index = 0;

  for (const txn of unique) {
    const matchedExisting = findExistingTxnMatch(txn, input.existing);
    const alreadyAdded = matchedExisting?.reason === 'merchant';
    const possibleDuplicate = matchedExisting?.reason === 'amount' || hasPostedFeedTwin(txn, unique);
    if (alreadyAdded || possibleDuplicate) alreadyAddedCount += 1;
    const { prefill, assignment } = chooseTxnPrefill({
      merchantKey: txn.merchantKey,
      amount: txn.amount,
      description: txn.description,
      existing: input.existing,
      lines: input.lines,
      aiGuess: guessByMerchant.get(txn.merchantKey) ?? null,
    });
    // Statement pending stays unticked. Bank-feed pending can be filed early (sync swaps it),
    // unless this batch already has the posted twin — prefer that one.
    const statementPending = Boolean(txn.pending) && !txn.sourceId;
    rows.push({
      ...txn,
      id: `review-${index++}`,
      alreadyAdded,
      possibleDuplicate,
      matchedExisting,
      selected: !alreadyAdded && !possibleDuplicate && !statementPending,
      prefill,
      assignment: alreadyAdded || possibleDuplicate ? null : assignment,
    });
  }

  return { rows, alreadyAddedCount };
}

export function groupReviewRowsByDate(rows: readonly ReviewTxnRow[]): Array<{ date: string; rows: ReviewTxnRow[] }> {
  const order: string[] = [];
  const map = new Map<string, ReviewTxnRow[]>();
  for (const row of rows) {
    if (!map.has(row.date)) {
      order.push(row.date);
      map.set(row.date, []);
    }
    map.get(row.date)!.push(row);
  }
  order.sort((a, b) => b.localeCompare(a));
  return order.map((date) => ({ date, rows: map.get(date)! }));
}
