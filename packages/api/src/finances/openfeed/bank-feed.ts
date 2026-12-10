import { randomUUID } from 'node:crypto';

import {
  bankFeedHistoryMonthsError,
  bankFeedHistoryRange,
  bankFeedLearnStatus,
  bankFeedTrackingFloor,
  bankFeedRangeError,
  bankFeedStartDateError,
  bankFeedSyncFrom,
  canEnterBudgetAmounts,
  canManageBudgetPlan,
  defaultBankFeedStartDate,
  financeKindForFeedAccount,
  financeValueFromFeedBalance,
  isCardAccount,
  mapOpenFeedTxn,
  ownTransferIds,
  reconcilePendingFeedTxns,
  type HouseholdRole,
  type OpenFeedTransaction,
} from '@kinexus/domain';
import type { SupabaseClient } from '@supabase/supabase-js';

import { cronAuthorized } from '../../prices.js';
import { createServiceClient, isServiceRoleConfigured } from '../../supabase-admin.js';
import {
  OpenFeedError,
  consentUrl,
  decryptSecret,
  discovery,
  encryptSecret,
  exchangeCode,
  getAccountBalance,
  listAccounts,
  listTransactions,
  openFeedConfigured,
  pushAuthorizationRequest,
  randomToken,
  refreshTokens,
  type OpenFeedTokens,
} from './client.js';

type HandlerResult = { status: number; body: Record<string, unknown> };
type RedirectResult = { status: number; location: string };

type FeedRow = {
  id: string;
  household_id: string;
  budget_id: string;
  connected_by: string;
  grant_id: string | null;
  status: 'pending' | 'active' | 'needs_reauth' | 'suspended' | 'revoked';
  last_synced_at: string | null;
  sync_start_date: string | null;
};

type SecretRow = {
  feed_id: string;
  refresh_token_enc: string | null;
  access_token_enc: string | null;
  access_expires_at: string | null;
  oauth_state: string | null;
  consent_state: string | null;
  pkce_verifier_enc: string | null;
  flow_started_at: string | null;
};

const FLOW_TTL_MS = 20 * 60 * 1000;
const MANUAL_SYNC_MIN_MS = 5 * 60 * 1000;
// Hobby crons fire anywhere within their hour, so runs can be ~3h apart.
const CRON_STALE_MS = 2.5 * 60 * 60 * 1000;
const CRON_BATCH = 25;
const OVERLAP_DAYS = 10;
const UPSERT_CHUNK = 500;

// ---------- urls ----------

function publicOrigin(request: Request): string {
  const explicit =
    process.env.OPENFEED_REDIRECT_ORIGIN?.trim() || process.env.EXPO_PUBLIC_WEB_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, '');
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

function callbackUri(request: Request): string {
  return `${publicOrigin(request)}/budget/bank-feed/callback`;
}

function consentReturnUri(request: Request, consentState: string): string {
  // Path param (not query) — OpenFeed appends its own ?grantId=…&consented=… to this URL.
  return `${publicOrigin(request)}/budget/bank-feed/consent-return/${consentState}`;
}

function appReturnUrl(request: Request, query: Record<string, string>): string {
  const base =
    process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/$/, '') ||
    process.env.CORS_ORIGIN?.split(',')[0]?.trim().replace(/\/$/, '') ||
    publicOrigin(request);
  const url = new URL(`${base}/finances`);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url.toString();
}

function errorReason(err: unknown): string {
  if (err instanceof OpenFeedError) return err.code;
  return (err instanceof Error ? err.message : 'connect_failed').slice(0, 80);
}

// ---------- access ----------

async function memberRole(admin: SupabaseClient, userId: string, householdId: string): Promise<HouseholdRole | null> {
  const { data, error } = await admin
    .from('household_members')
    .select('role')
    .eq('household_id', householdId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return (data?.role as HouseholdRole | undefined) ?? null;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function notReady(): HandlerResult | null {
  if (!openFeedConfigured()) {
    return { status: 503, body: { error: 'Bank feeds are not configured on this server (OPENFEED_* env vars).' } };
  }
  if (!isServiceRoleConfigured()) return { status: 503, body: { error: 'API service role is not configured' } };
  return null;
}

// ---------- persistence ----------

async function loadSecret(admin: SupabaseClient, column: 'oauth_state' | 'consent_state', value: string) {
  const { data, error } = await admin.from('finance_bank_feed_secrets').select('*').eq(column, value).maybeSingle();
  if (error) throw error;
  return (data as SecretRow | null) ?? null;
}

async function loadFeed(admin: SupabaseClient, feedId: string): Promise<FeedRow | null> {
  const { data, error } = await admin.from('finance_bank_feeds').select('*').eq('id', feedId).maybeSingle();
  if (error) throw error;
  return (data as FeedRow | null) ?? null;
}

async function updateFeed(admin: SupabaseClient, feedId: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await admin.from('finance_bank_feeds').update(patch).eq('id', feedId);
  if (error) throw error;
}

async function storeTokens(admin: SupabaseClient, feedId: string, tokens: OpenFeedTokens, previousRefresh: string | null) {
  const refresh = tokens.refreshToken ?? previousRefresh;
  const { error } = await admin
    .from('finance_bank_feed_secrets')
    .update({
      access_token_enc: encryptSecret(tokens.accessToken),
      access_expires_at: tokens.expiresAt,
      refresh_token_enc: refresh ? encryptSecret(refresh) : null,
    })
    .eq('feed_id', feedId);
  if (error) throw error;
}

async function accessTokenFor(admin: SupabaseClient, feedId: string): Promise<string> {
  const { data, error } = await admin.from('finance_bank_feed_secrets').select('*').eq('feed_id', feedId).maybeSingle();
  if (error) throw error;
  const secret = data as SecretRow | null;
  if (!secret?.refresh_token_enc) throw new OpenFeedError('token_expired', 'Bank connection needs to be reconnected');
  const expires = secret.access_expires_at ? Date.parse(secret.access_expires_at) : 0;
  if (secret.access_token_enc && expires > Date.now() + 60_000) return decryptSecret(secret.access_token_enc);
  const refresh = decryptSecret(secret.refresh_token_enc);
  const tokens = await refreshTokens(refresh);
  await storeTokens(admin, feedId, tokens, refresh);
  return tokens.accessToken;
}

/** CDR: once sharing stops, drop tokens and any not-yet-reconciled data. */
async function purgeRevoked(admin: SupabaseClient, feedId: string, detail: string): Promise<void> {
  await admin
    .from('finance_bank_feed_secrets')
    .update({ refresh_token_enc: null, access_token_enc: null, access_expires_at: null })
    .eq('feed_id', feedId);
  await admin.from('finance_bank_feed_txns').delete().eq('feed_id', feedId).eq('status', 'new');
  await updateFeed(admin, feedId, { status: 'revoked', grant_id: null, status_detail: detail.slice(0, 300) });
}

// ---------- sync ----------

export type FeedSyncResult = { feedId: string; added: number; error?: string };

export type SyncFeedOptions = {
  /** Manual date-range pull; doesn't move the incremental sync position. */
  range?: { from: string; to: string };
  /**
   * Setup's learning pull: rows before the feed's start date are stored as 'history'
   * (learned from, never in the inbox or the budget); rows from the start date go to the inbox.
   */
  learn?: boolean;
};

/**
 * Pull transactions for a feed. Without a range this is the normal incremental sync
 * (from the chosen start date / last sync).
 */
export async function syncFeed(
  admin: SupabaseClient,
  feed: FeedRow,
  options: SyncFeedOptions = {},
): Promise<FeedSyncResult> {
  const { range, learn = false } = options;
  if (feed.status !== 'active') return { feedId: feed.id, added: 0, error: `Feed is ${feed.status}` };
  const trackingFloor = bankFeedTrackingFloor(feed.sync_start_date);
  try {
    const accessToken = await accessTokenFor(admin, feed.id);

    const accounts = await listAccounts(accessToken);
    if (accounts.length > 0) {
      const { error } = await admin.from('finance_bank_feed_accounts').upsert(
        accounts.map((account) => ({
          household_id: feed.household_id,
          feed_id: feed.id,
          account_id: account.accountId,
          display_name: account.displayName || 'Account',
          provider_name: account.providerName ?? null,
          masked_number: account.maskedNumber ?? null,
          product_category: account.productCategory ?? null,
        })),
        { onConflict: 'feed_id,account_id', ignoreDuplicates: false },
      );
      if (error) throw error;
    }

    const { data: accountRows, error: accountsError } = await admin
      .from('finance_bank_feed_accounts')
      .select(
        'id, account_id, enabled, assets_enabled, display_name, provider_name, product_category, finance_account_id, household_id',
      )
      .eq('feed_id', feed.id);
    if (accountsError) throw accountsError;
    const shared = new Set(accounts.filter((a) => (a.status ?? 'OPEN') !== 'CLOSED').map((a) => a.accountId));
    // Budget and Assets pick accounts independently against the same OpenFeed grant.
    const budgetRows = (accountRows ?? []).filter(
      (row) => row.enabled && shared.has(row.account_id as string),
    );
    const assetRows = (accountRows ?? []).filter(
      (row) => row.assets_enabled && shared.has(row.account_id as string),
    );
    const enabled = budgetRows.map((row) => row.account_id as string);

    const oldest =
      range?.from ??
      bankFeedSyncFrom({ syncStartDate: feed.sync_start_date, lastSyncedAt: feed.last_synced_at, overlapDays: OVERLAP_DAYS });
    let added = 0;
    for (const accountId of enabled) {
      const raw = await listTransactions<OpenFeedTransaction>(accessToken, accountId, oldest, range?.to);
      const fetched = raw
        .map((txn) => mapOpenFeedTxn(txn))
        .filter((txn): txn is NonNullable<typeof txn> => txn !== null);
      let storedQuery = admin
        .from('finance_bank_feed_txns')
        .select('id, external_id, account_id, txn_date, amount, executed_at, merchant_key, status, budget_txn_id, reconciled_by, reconciled_at')
        .eq('feed_id', feed.id)
        .eq('account_id', accountId)
        .eq('pending', true)
        .gte('txn_date', oldest);
      if (range?.to) storedQuery = storedQuery.lte('txn_date', range.to);
      const { data: storedPending, error: storedError } = await storedQuery;
      if (storedError) throw storedError;
      const pendingRows = storedPending ?? [];
      const plan = reconcilePendingFeedTxns(
        fetched,
        pendingRows.map((row) => ({
          id: row.id as string,
          externalId: row.external_id as string,
          accountId: row.account_id as string,
          date: row.txn_date as string,
          amount: Number(row.amount),
          executedAt: (row.executed_at as string | null) ?? null,
          merchantKey: (row.merchant_key as string | null) ?? undefined,
        })),
      );
      const rows = plan.rows.map((txn) => ({
          household_id: feed.household_id,
          feed_id: feed.id,
          account_id: txn.accountId,
          external_id: txn.externalId,
          txn_date: txn.date,
          description: txn.description,
          merchant_key: txn.merchantKey,
          amount: txn.amount,
          status: learn ? bankFeedLearnStatus(txn.date, trackingFloor) : 'new',
          pending: txn.pending,
          executed_at: txn.executedAt,
        }));
      for (let i = 0; i < rows.length; i += UPSERT_CHUNK) {
        const { data, error } = await admin
          .from('finance_bank_feed_txns')
          .upsert(rows.slice(i, i + UPSERT_CHUNK), { onConflict: 'feed_id,external_id', ignoreDuplicates: true })
          .select('id');
        if (error) throw error;
        added += data?.length ?? 0;
      }
      await settlePending(admin, feed.id, plan, pendingRows, fetched);
    }

    // A history row on or after the start date (start date moved earlier, or learned before
    // a sync reached it) is a real budget-period transaction: move it to the inbox.
    const { error: promoteError } = await admin
      .from('finance_bank_feed_txns')
      .update({ status: 'new' })
      .eq('feed_id', feed.id)
      .eq('status', 'history')
      .gte('txn_date', trackingFloor);
    if (promoteError) throw promoteError;

    await clearOwnTransfers(admin, feed.household_id);
    await syncFeedAccountAssets(admin, feed.household_id, feed.connected_by, accessToken, assetRows);

    await updateFeed(
      admin,
      feed.id,
      range
        ? { last_sync_error: null }
        : { last_synced_at: new Date().toISOString(), last_sync_error: null, status_detail: null },
    );
    return { feedId: feed.id, added };
  } catch (err) {
    if (err instanceof OpenFeedError) {
      if (err.code === 'grant_revoked') {
        await purgeRevoked(admin, feed.id, err.message);
      } else if (err.code === 'token_expired') {
        await updateFeed(admin, feed.id, { status: 'needs_reauth', status_detail: err.message.slice(0, 300) });
      } else if (err.code === 'credit_exhausted') {
        await updateFeed(admin, feed.id, {
          status: 'suspended',
          status_detail: 'Bank feed paused — the Kinexus OpenFeed account is out of credits.',
        });
      } else {
        await updateFeed(admin, feed.id, { last_sync_error: err.message.slice(0, 300) });
      }
      return { feedId: feed.id, added: 0, error: err.code };
    }
    const message = err instanceof Error ? err.message : 'Sync failed';
    await updateFeed(admin, feed.id, { last_sync_error: message.slice(0, 300) }).catch(() => undefined);
    return { feedId: feed.id, added: 0, error: message };
  }
}

type FeedAccountAssetRow = {
  id: unknown;
  account_id: unknown;
  display_name: unknown;
  provider_name: unknown;
  product_category: unknown;
  finance_account_id: unknown;
  household_id: unknown;
};

/**
 * Pull live balances for Assets-selected shared accounts and mirror them onto Assets
 * (create a finance_accounts row the first time, then keep value in sync).
 */
async function syncFeedAccountAssets(
  admin: SupabaseClient,
  householdId: string,
  createdBy: string,
  accessToken: string,
  rows: FeedAccountAssetRow[],
): Promise<void> {
  for (const row of rows) {
    const rowId = row.id as string;
    const accountId = row.account_id as string;
    const displayName = ((row.display_name as string) || 'Account').trim() || 'Account';
    const providerName = ((row.provider_name as string | null) ?? null)?.trim() || null;
    const productCategory = (row.product_category as string | null) ?? null;
    // Cards stay on the budget feed for transactions; Assets only tracks savings/trans balances.
    if (isCardAccount(productCategory)) continue;

    const kind = financeKindForFeedAccount(productCategory);

    let balance: number | null = null;
    try {
      const live = await getAccountBalance(accessToken, accountId);
      balance = live?.currentBalance ?? live?.availableBalance ?? null;
    } catch {
      // Balance is best-effort; don't fail the whole txn sync for one account.
      balance = null;
    }

    const value = balance == null ? null : financeValueFromFeedBalance(balance);
    const now = new Date().toISOString();
    let financeAccountId = (row.finance_account_id as string | null) ?? null;

    if (!financeAccountId) {
      financeAccountId = randomUUID();
      const { error: insertError } = await admin.from('finance_accounts').insert({
        id: financeAccountId,
        household_id: householdId,
        created_by: createdBy,
        name: displayName,
        kind,
        institution: providerName,
        value: value ?? 0,
        notes: null,
      });
      if (insertError) throw insertError;
    } else if (value != null) {
      const { error: updateError } = await admin
        .from('finance_accounts')
        .update({ value, institution: providerName })
        .eq('id', financeAccountId)
        .eq('household_id', householdId);
      if (updateError) throw updateError;
    }

    const { error: linkError } = await admin
      .from('finance_bank_feed_accounts')
      .update({
        finance_account_id: financeAccountId,
        balance,
        balance_updated_at: balance == null ? null : now,
      })
      .eq('id', rowId);
    if (linkError) throw linkError;
  }
}

type StoredPendingRow = {
  id: unknown;
  status: unknown;
  budget_txn_id: unknown;
  reconciled_by: unknown;
  reconciled_at: unknown;
};

/**
 * Pending charges that have posted hand their inbox decision (filed / cleared) to the posted
 * row, then go; ones the bank dropped without posting go too (unless already filed).
 */
async function settlePending(
  admin: SupabaseClient,
  feedId: string,
  plan: ReturnType<typeof reconcilePendingFeedTxns>,
  stored: StoredPendingRow[],
  fetched: { externalId: string; date: string; amount: number }[],
): Promise<void> {
  const byId = new Map(stored.map((row) => [row.id as string, row]));
  const postedByExt = new Map(fetched.map((txn) => [txn.externalId, txn]));
  const remove: string[] = [];
  for (const { pendingId, externalId } of plan.posted) {
    const pending = byId.get(pendingId);
    if (!pending) continue;
    const status = pending.status as string;
    if (status === 'imported' || status === 'dismissed') {
      const { error } = await admin
        .from('finance_bank_feed_txns')
        .update({
          status,
          budget_txn_id: (pending.budget_txn_id as string | null) ?? null,
          reconciled_by: (pending.reconciled_by as string | null) ?? null,
          reconciled_at: (pending.reconciled_at as string | null) ?? new Date().toISOString(),
        })
        .eq('feed_id', feedId)
        .eq('external_id', externalId)
        .in('status', ['new', 'history']);
      if (error) throw error;
      const posted = postedByExt.get(externalId);
      if (status === 'imported' && pending.budget_txn_id && posted) {
        // The posted charge is the real one (tips, final amount, posting date).
        const { error: budgetError } = await admin
          .from('finance_budget_txns')
          .update({ amount: posted.amount, txn_date: posted.date })
          .eq('id', pending.budget_txn_id as string);
        if (budgetError) throw budgetError;
      }
    }
    remove.push(pendingId);
  }
  for (const id of plan.vanished) {
    if (byId.get(id)?.status !== 'imported') remove.push(id);
  }
  if (remove.length === 0) return;
  const { error } = await admin.from('finance_bank_feed_txns').delete().in('id', remove).eq('pending', true);
  if (error) throw error;
}

/**
 * Money moving between the household's own connected accounts (both sides of a transfer,
 * credit card repayments) isn't spending or income: take it out of the inbox.
 */
async function clearOwnTransfers(admin: SupabaseClient, householdId: string): Promise<void> {
  const [{ data: rows, error }, { data: accounts, error: accountsError }] = await Promise.all([
    admin
      .from('finance_bank_feed_txns')
      .select('id, account_id, txn_date, description, amount')
      .eq('household_id', householdId)
      .eq('status', 'new')
      .eq('pending', false),
    admin.from('finance_bank_feed_accounts').select('account_id, product_category').eq('household_id', householdId),
  ]);
  if (error) throw error;
  if (accountsError) throw accountsError;
  const cards = new Set((accounts ?? []).filter((a) => isCardAccount(a.product_category)).map((a) => a.account_id as string));
  const ids = ownTransferIds(
    (rows ?? []).map((row) => ({
      id: row.id as string,
      accountId: row.account_id as string,
      date: row.txn_date as string,
      description: (row.description as string) ?? '',
      amount: Number(row.amount),
    })),
    cards,
  );
  if (ids.length === 0) return;
  const { error: updateError } = await admin
    .from('finance_bank_feed_txns')
    .update({ status: 'dismissed', reconciled_at: new Date().toISOString() })
    .in('id', ids)
    .eq('status', 'new');
  if (updateError) throw updateError;
}

/** Grant established: mark active and pull the first batch. */
async function activateFeed(admin: SupabaseClient, feedId: string, grantId: string): Promise<void> {
  await updateFeed(admin, feedId, { status: 'active', grant_id: grantId, status_detail: null, last_sync_error: null });
  const feed = await loadFeed(admin, feedId);
  if (feed) await syncFeed(admin, feed);
}

// ---------- handlers ----------

export async function handleBankFeedConnect(
  request: Request,
  userId: string,
  body: { householdId?: unknown; budgetId?: unknown; startDate?: unknown },
): Promise<HandlerResult> {
  const blocked = notReady();
  if (blocked) return blocked;
  const householdId = str(body.householdId);
  const budgetId = str(body.budgetId);
  if (!householdId || !budgetId) return { status: 400, body: { error: 'householdId and budgetId are required' } };

  const admin = createServiceClient();
  const role = await memberRole(admin, userId, householdId);
  if (!canEnterBudgetAmounts(role)) return { status: 403, body: { error: 'You do not have access to this budget' } };
  const { data: budget, error: budgetError } = await admin
    .from('finance_budgets')
    .select('id')
    .eq('id', budgetId)
    .eq('household_id', householdId)
    .maybeSingle();
  if (budgetError) throw budgetError;
  if (!budget) return { status: 404, body: { error: 'Budget not found' } };

  const { data: existing, error: existingError } = await admin
    .from('finance_bank_feeds')
    .select('*')
    .eq('household_id', householdId)
    .eq('connected_by', userId)
    .eq('provider', 'openfeed')
    .maybeSingle();
  if (existingError) throw existingError;

  // Start date is chosen once, when (re)connecting. Ignored when amending an active feed's accounts.
  const rawStart = str(body.startDate);
  if (rawStart) {
    const startError = bankFeedStartDateError(rawStart);
    if (startError) return { status: 400, body: { error: startError } };
  }

  let feed = existing as FeedRow | null;
  if (!feed) {
    const { data, error } = await admin
      .from('finance_bank_feeds')
      .insert({
        household_id: householdId,
        budget_id: budgetId,
        connected_by: userId,
        status: 'pending',
        sync_start_date: rawStart || defaultBankFeedStartDate(),
      })
      .select('*')
      .single();
    if (error) throw error;
    feed = data as FeedRow;
  } else if (feed.status !== 'active') {
    await updateFeed(admin, feed.id, {
      status: 'pending',
      budget_id: budgetId,
      // A new start date restarts the first pull from that date (dedupe keeps it safe).
      ...(rawStart ? { sync_start_date: rawStart, last_synced_at: null } : {}),
    });
  }

  const state = randomToken();
  const verifier = randomToken(48);
  const { error: secretError } = await admin.from('finance_bank_feed_secrets').upsert(
    {
      feed_id: feed.id,
      oauth_state: state,
      consent_state: null,
      pkce_verifier_enc: encryptSecret(verifier),
      flow_started_at: new Date().toISOString(),
    },
    { onConflict: 'feed_id' },
  );
  if (secretError) throw secretError;

  try {
    const url = await pushAuthorizationRequest({
      redirectUri: callbackUri(request),
      state,
      nonce: randomToken(16),
      codeVerifier: verifier,
      // Re-connecting an active feed amends the same grant (e.g. to share more accounts).
      grantId: feed.status === 'active' ? feed.grant_id : null,
    });
    return { status: 200, body: { url } };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not start bank connection';
    return { status: 502, body: { error: message } };
  }
}

export async function handleBankFeedCallback(request: Request): Promise<RedirectResult> {
  const url = new URL(request.url);
  const fail = (reason: string) => ({ status: 302, location: appReturnUrl(request, { bankFeed: 'error', reason }) });
  const oauthError = url.searchParams.get('error');
  if (oauthError) return fail(oauthError.slice(0, 80));
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) return fail('missing_code');
  if (notReady()) return fail('not_configured');

  try {
    const admin = createServiceClient();
    const secret = await loadSecret(admin, 'oauth_state', state);
    if (!secret || !secret.pkce_verifier_enc) return fail('invalid_state');
    if (!secret.flow_started_at || Date.now() - Date.parse(secret.flow_started_at) > FLOW_TTL_MS) {
      return fail('expired');
    }
    // RFC 9207 mix-up defence.
    const iss = url.searchParams.get('iss');
    const disco = await discovery();
    if (iss && iss.replace(/\/$/, '') !== disco.issuer.replace(/\/$/, '')) return fail('issuer_mismatch');

    const verifier = decryptSecret(secret.pkce_verifier_enc);
    const tokens = await exchangeCode({ code, codeVerifier: verifier, redirectUri: callbackUri(request) });
    if (!tokens.refreshToken) return fail('no_refresh_token');

    const consentState = tokens.grantId ? null : randomToken();
    const { error } = await admin
      .from('finance_bank_feed_secrets')
      .update({
        oauth_state: null,
        pkce_verifier_enc: null,
        consent_state: consentState,
        refresh_token_enc: encryptSecret(tokens.refreshToken),
        access_token_enc: encryptSecret(tokens.accessToken),
        access_expires_at: tokens.expiresAt,
      })
      .eq('feed_id', secret.feed_id);
    if (error) throw error;

    if (tokens.grantId) {
      await activateFeed(admin, secret.feed_id, tokens.grantId);
      return { status: 302, location: appReturnUrl(request, { bankFeed: 'connected' }) };
    }
    // No disclosure grant yet — send the user to pick accounts to share.
    return { status: 302, location: consentUrl(consentReturnUri(request, consentState!)) };
  } catch (err) {
    return fail(errorReason(err));
  }
}

export async function handleBankFeedConsentReturn(request: Request, consentState: string): Promise<RedirectResult> {
  const url = new URL(request.url);
  const fail = (reason: string) => ({ status: 302, location: appReturnUrl(request, { bankFeed: 'error', reason }) });
  if (!consentState) return fail('invalid_state');
  if (notReady()) return fail('not_configured');

  try {
    const admin = createServiceClient();
    const secret = await loadSecret(admin, 'consent_state', consentState);
    if (!secret) return fail('invalid_state');
    if (!secret.flow_started_at || Date.now() - Date.parse(secret.flow_started_at) > FLOW_TTL_MS) {
      return fail('expired');
    }
    await admin.from('finance_bank_feed_secrets').update({ consent_state: null }).eq('feed_id', secret.feed_id);

    if (url.searchParams.get('consented') !== 'true') {
      await updateFeed(admin, secret.feed_id, {
        status_detail: `Sharing not completed (${(url.searchParams.get('reason') ?? 'declined').slice(0, 60)})`,
      });
      return fail('declined');
    }
    const grantId = url.searchParams.get('grantId');
    if (!grantId || !secret.refresh_token_enc) return fail('missing_grant');

    const refresh = decryptSecret(secret.refresh_token_enc);
    const tokens = await refreshTokens(refresh);
    await storeTokens(admin, secret.feed_id, tokens, refresh);
    if (tokens.grantId !== grantId) return fail('grant_mismatch');

    await activateFeed(admin, secret.feed_id, grantId);
    return { status: 302, location: appReturnUrl(request, { bankFeed: 'connected' }) };
  } catch (err) {
    return fail(errorReason(err));
  }
}

export async function handleBankFeedSync(userId: string, body: { householdId?: unknown }): Promise<HandlerResult> {
  const blocked = notReady();
  if (blocked) return blocked;
  const householdId = str(body.householdId);
  if (!householdId) return { status: 400, body: { error: 'householdId is required' } };
  const admin = createServiceClient();
  const role = await memberRole(admin, userId, householdId);
  if (!canEnterBudgetAmounts(role)) return { status: 403, body: { error: 'You do not have access to this budget' } };

  const { data, error } = await admin
    .from('finance_bank_feeds')
    .select('*')
    .eq('household_id', householdId)
    .eq('status', 'active');
  if (error) throw error;
  const results: FeedSyncResult[] = [];
  for (const feed of (data as FeedRow[] | null) ?? []) {
    if (feed.last_synced_at && Date.now() - Date.parse(feed.last_synced_at) < MANUAL_SYNC_MIN_MS) {
      // Too soon to ask the bank again, but tidying transfers already in the inbox is free.
      await clearOwnTransfers(admin, householdId);
      results.push({ feedId: feed.id, added: 0 });
      continue;
    }
    results.push(await syncFeed(admin, feed));
  }
  return {
    status: 200,
    body: { added: results.reduce((sum, r) => sum + r.added, 0), results },
  };
}

/** Manual "Pull transactions" for a date range, across the household's active feeds. */
export async function handleBankFeedPull(
  userId: string,
  body: { householdId?: unknown; from?: unknown; to?: unknown },
): Promise<HandlerResult> {
  const blocked = notReady();
  if (blocked) return blocked;
  const householdId = str(body.householdId);
  if (!householdId) return { status: 400, body: { error: 'householdId is required' } };
  const from = str(body.from);
  const to = str(body.to);
  const rangeError = bankFeedRangeError(from, to);
  if (rangeError) return { status: 400, body: { error: rangeError } };

  const admin = createServiceClient();
  const role = await memberRole(admin, userId, householdId);
  if (!canEnterBudgetAmounts(role)) return { status: 403, body: { error: 'You do not have access to this budget' } };

  const { data, error } = await admin
    .from('finance_bank_feeds')
    .select('*')
    .eq('household_id', householdId)
    .eq('status', 'active');
  if (error) throw error;
  const feeds = (data as FeedRow[] | null) ?? [];
  if (feeds.length === 0) return { status: 400, body: { error: 'Connect a bank first' } };

  const results: FeedSyncResult[] = [];
  for (const feed of feeds) results.push(await syncFeed(admin, feed, { range: { from, to } }));
  const failed = results.filter((r) => r.error);
  if (failed.length === results.length) {
    return { status: 502, body: { error: `Couldn’t pull transactions (${failed[0]!.error})`, results } };
  }
  return { status: 200, body: { added: results.reduce((sum, r) => sum + r.added, 0), results } };
}

/**
 * Budget setup's "How far back?": pulls the last N months from every active feed so setup
 * can learn shops, bills and averages. Rows before each feed's start date are stored as
 * history only; nothing is posted to the budget.
 */
export async function handleBankFeedHistory(
  userId: string,
  body: { householdId?: unknown; months?: unknown },
): Promise<HandlerResult> {
  const blocked = notReady();
  if (blocked) return blocked;
  const householdId = str(body.householdId);
  if (!householdId) return { status: 400, body: { error: 'householdId is required' } };
  const monthsError = bankFeedHistoryMonthsError(body.months);
  if (monthsError) return { status: 400, body: { error: monthsError } };
  const { from, to } = bankFeedHistoryRange(Number(body.months));

  const admin = createServiceClient();
  const role = await memberRole(admin, userId, householdId);
  if (!canEnterBudgetAmounts(role)) return { status: 403, body: { error: 'You do not have access to this budget' } };

  const { data, error } = await admin
    .from('finance_bank_feeds')
    .select('*')
    .eq('household_id', householdId)
    .eq('status', 'active');
  if (error) throw error;
  const feeds = (data as FeedRow[] | null) ?? [];
  if (feeds.length === 0) return { status: 400, body: { error: 'Connect a bank first' } };

  const results: FeedSyncResult[] = [];
  for (const feed of feeds) results.push(await syncFeed(admin, feed, { range: { from, to }, learn: true }));
  const failed = results.filter((r) => r.error);
  if (failed.length === results.length) {
    return { status: 502, body: { error: `Couldn’t read your bank history (${failed[0]!.error})`, results } };
  }
  return { status: 200, body: { added: results.reduce((sum, r) => sum + r.added, 0), from, to, results } };
}

/** Forget setup's learning history once setup is done (the shop rules it taught stay). */
export async function handleBankFeedHistoryClear(userId: string, body: { householdId?: unknown }): Promise<HandlerResult> {
  if (!isServiceRoleConfigured()) return { status: 503, body: { error: 'API service role is not configured' } };
  const householdId = str(body.householdId);
  if (!householdId) return { status: 400, body: { error: 'householdId is required' } };
  const admin = createServiceClient();
  const role = await memberRole(admin, userId, householdId);
  if (!canEnterBudgetAmounts(role)) return { status: 403, body: { error: 'You do not have access to this budget' } };
  const { data, error } = await admin
    .from('finance_bank_feed_txns')
    .delete()
    .eq('household_id', householdId)
    .eq('status', 'history')
    .select('id');
  if (error) throw error;
  return { status: 200, body: { removed: data?.length ?? 0 } };
}

export async function handleBankFeedDisconnect(userId: string, body: { feedId?: unknown }): Promise<HandlerResult> {
  if (!isServiceRoleConfigured()) return { status: 503, body: { error: 'API service role is not configured' } };
  const feedId = str(body.feedId);
  if (!feedId) return { status: 400, body: { error: 'feedId is required' } };
  const admin = createServiceClient();
  const feed = await loadFeed(admin, feedId);
  if (!feed) return { status: 404, body: { error: 'Bank feed not found' } };
  const role = await memberRole(admin, userId, feed.household_id);
  if (feed.connected_by !== userId && !canManageBudgetPlan(role)) {
    return { status: 403, body: { error: 'Only the person who connected this bank, or a budget admin, can disconnect it' } };
  }
  // Cascades to secrets, accounts and un-reconciled inbox rows. Budget txns already
  // reconciled from the feed are the household's own records and stay.
  const { error } = await admin.from('finance_bank_feeds').delete().eq('id', feedId);
  if (error) throw error;
  return { status: 200, body: { ok: true } };
}

export async function handleBankFeedCron(request: Request): Promise<HandlerResult> {
  if (!cronAuthorized(request)) return { status: 401, body: { error: 'Unauthorized' } };
  if (!openFeedConfigured() || !isServiceRoleConfigured()) return { status: 200, body: { skipped: 'not_configured' } };
  const admin = createServiceClient();
  const staleBefore = new Date(Date.now() - CRON_STALE_MS).toISOString();
  const { data, error } = await admin
    .from('finance_bank_feeds')
    .select('*')
    .eq('status', 'active')
    .or(`last_synced_at.is.null,last_synced_at.lt.${staleBefore}`)
    .order('last_synced_at', { ascending: true, nullsFirst: true })
    .limit(CRON_BATCH);
  if (error) throw error;
  const results: FeedSyncResult[] = [];
  for (const feed of (data as FeedRow[] | null) ?? []) {
    results.push(await syncFeed(admin, feed));
  }
  return {
    status: 200,
    body: {
      feeds: results.length,
      added: results.reduce((sum, r) => sum + r.added, 0),
      failed: results.filter((r) => r.error).length,
    },
  };
}
