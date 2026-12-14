import { Platform } from 'react-native';

import type {
  AiMerchantGuess,
  CollectibleKind,
  CollectibleSearchHit,
  FinanceCryptoQuote,
  FinanceMetalQuote,
  FinanceShareQuote,
  HistoryTxn,
  MetalKind,
} from '@kinexus/domain';

import { supabase } from '@/src/lib/supabase';

function configuredUrl(): string {
  return process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') ?? '';
}

export function isQuotesApiConfigured(): boolean {
  if (configuredUrl()) return true;
  return Platform.OS === 'web';
}

async function post<T>(path: string, body: unknown): Promise<T> {
  if (!isQuotesApiConfigured()) {
    throw new Error('Quotes API is not configured. Set EXPO_PUBLIC_API_URL and run the API server.');
  }
  if (!supabase) throw new Error('Sign in required');
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sign in required');
  let res: Response;
  try {
    res = await fetch(`${configuredUrl()}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    if (err instanceof TypeError || (err instanceof Error && /failed to fetch|networkerror|econnrefused/i.test(err.message))) {
      throw new Error('Could not reach the catalog API. Restart with npm run dev so the API on port 5301 is running.');
    }
    throw err;
  }
  const payload = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(payload.error ?? `Request failed (${res.status})`);
  return payload;
}

export async function fetchShareQuotes(symbols: string[]): Promise<{ quotes: FinanceShareQuote[]; missing: string[] }> {
  return post('/quotes', { symbols });
}

export async function fetchCryptoQuotes(
  symbols: string[],
  currency: string,
): Promise<{ quotes: FinanceCryptoQuote[]; missing: string[] }> {
  return post('/quotes/crypto', { symbols, currency });
}

export async function fetchMetalQuotes(
  metals: MetalKind[],
  currency: string,
): Promise<{ quotes: FinanceMetalQuote[]; missing: string[] }> {
  return post('/quotes/metals', { metals, currency });
}

export async function searchCollectibleCatalog(
  kind: CollectibleKind,
  query: string,
  currency: string,
): Promise<CollectibleSearchHit[]> {
  const payload = await post<{ results?: CollectibleSearchHit[] }>('/collectibles/search', { kind, query, currency });
  return payload.results ?? [];
}

export async function lookupCollectibleCatalog(input: {
  kind: CollectibleKind;
  catalogId: string;
  sourceUrl?: string | null;
  currency: string;
}): Promise<CollectibleSearchHit> {
  const payload = await post<{ result?: CollectibleSearchHit }>('/collectibles/lookup', input);
  if (!payload.result) throw new Error('No catalog match for that item');
  return payload.result;
}

export async function classifyBudgetMerchants(input: {
  householdId: string;
  merchants: Array<{ merchantKey: string; sample: string; count: number; total: number; kind: 'income' | 'expense' }>;
  categories: Array<{ kind: 'income' | 'expense'; name: string }>;
}): Promise<AiMerchantGuess[]> {
  if (input.merchants.length === 0) return [];
  const payload = await post<{ assignments?: AiMerchantGuess[] }>('/budget/classify', input);
  return payload.assignments ?? [];
}

/** Usual billing cycle for bills the app's own table can't place (outside Australia, unknown type). */
export async function suggestBillCycles(input: {
  householdId: string;
  location: string;
  bills: Array<{ key: string; name: string }>;
}): Promise<Array<{ key: string; cadence: 'monthly' | 'bimonthly' | 'quarterly' | 'half_yearly' | 'yearly' }>> {
  if (input.bills.length === 0) return [];
  const payload = await post<{ bills?: Array<{ key: string; cadence: 'monthly' | 'bimonthly' | 'quarterly' | 'half_yearly' | 'yearly' }> }>(
    '/budget/bill-cycles',
    input,
  );
  return payload.bills ?? [];
}

export type BankScreenshotTxn = {
  date: string;
  description: string;
  amount: number;
  pending: boolean;
  merchantKey: string;
};

export async function readBudgetTransactionsFromScreenshots(input: {
  householdId: string;
  localDate: string;
  images: Array<{ mime: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string }>;
}): Promise<{ transactions: BankScreenshotTxn[]; skipped: number }> {
  if (input.images.length === 0) return { transactions: [], skipped: 0 };
  const payload = await post<{ transactions?: BankScreenshotTxn[]; skipped?: number }>(
    '/budget/transactions/read',
    input,
  );
  return {
    transactions: payload.transactions ?? [],
    skipped: payload.skipped ?? 0,
  };
}

// ---------- OpenFeed bank feeds ----------

/** Starts the OpenFeed connection; returns the URL to send the user to. */
export async function startBankFeedConnect(input: {
  householdId: string;
  budgetId: string;
  startDate?: string;
}): Promise<string> {
  const payload = await post<{ url?: string }>('/budget/bank-feed/connect', input);
  if (!payload.url) throw new Error('No bank connection URL returned');
  return payload.url;
}

export async function syncBankFeeds(householdId: string): Promise<{ added: number }> {
  const payload = await post<{ added?: number }>('/budget/bank-feed/sync', { householdId });
  return { added: payload.added ?? 0 };
}

export async function pullBankFeedRange(input: {
  householdId: string;
  from: string;
  to: string;
}): Promise<{ added: number }> {
  const payload = await post<{ added?: number }>('/budget/bank-feed/pull', input);
  return { added: payload.added ?? 0 };
}

export async function disconnectBankFeed(feedId: string): Promise<void> {
  await post('/budget/bank-feed/disconnect', { feedId });
}

/** Setup's learning pull: the last `months` of bank history, kept out of the budget. */
export async function pullBankFeedHistory(input: {
  householdId: string;
  months: number;
}): Promise<{ added: number; from: string; to: string }> {
  const payload = await post<{ added?: number; from?: string; to?: string }>('/budget/bank-feed/history', input);
  return { added: payload.added ?? 0, from: payload.from ?? '', to: payload.to ?? '' };
}

/** Forget setup's learning history (shop rules it taught are kept). */
export async function clearBankFeedHistory(householdId: string): Promise<{ removed: number }> {
  const payload = await post<{ removed?: number }>('/budget/bank-feed/history/clear', { householdId });
  return { removed: payload.removed ?? 0 };
}

const HISTORY_PAGE = 1000;

/**
 * Bank transactions setup learns from: history rows plus unsorted inbox rows from the
 * window (already-imported or dismissed rows are left out).
 */
export async function loadBankFeedHistory(input: {
  householdId: string;
  from: string;
  to: string;
}): Promise<HistoryTxn[]> {
  if (!supabase) throw new Error('Sign in required');
  const out: HistoryTxn[] = [];
  for (let page = 0; page < 50; page += 1) {
    const { data, error } = await supabase
      .from('finance_bank_feed_txns')
      .select('id, account_id, txn_date, description, merchant_key, amount')
      .eq('household_id', input.householdId)
      .in('status', ['history', 'new'])
      .eq('pending', false)
      .gte('txn_date', input.from)
      .lte('txn_date', input.to)
      .order('txn_date', { ascending: true })
      .order('id', { ascending: true })
      .range(page * HISTORY_PAGE, (page + 1) * HISTORY_PAGE - 1);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      out.push({
        id: row.id,
        accountId: row.account_id,
        date: String(row.txn_date).slice(0, 10),
        description: row.description,
        merchantKey: row.merchant_key,
        amount: Number(row.amount),
      });
    }
    if (!data || data.length < HISTORY_PAGE) break;
  }
  return out;
}

export type CryptoWalletSyncResult = { walletId: string; ok: boolean; assets: number; error?: string };

export async function syncCryptoWallets(
  householdId: string,
  walletIds?: string[],
): Promise<{ results: CryptoWalletSyncResult[] }> {
  return post('/crypto/wallets/sync', { householdId, walletIds });
}
