import { convertQuotedMoney, fromBaseUnits } from '@kinexus/domain';
import type { SupabaseClient } from '@supabase/supabase-js';

import { createUserClient, readBearerToken } from '../../auth.js';
import { cronAuthorized } from '../../prices.js';
import { createServiceClient, isServiceRoleConfigured } from '../../supabase-admin.js';
import { readChainAssets, type ChainAsset } from './chains.js';
import { fetchLlamaPrices, llamaLookup } from './pricing.js';

type WalletRow = { id: string; household_id: string; chain: string; address: string };

const MAX_PER_REQUEST = 25;
const CRON_BATCH = 120;

export type WalletSyncResult = { walletId: string; ok: boolean; assets: number; error?: string };

async function householdCurrency(client: SupabaseClient, householdId: string): Promise<string> {
  const { data } = await client.from('households').select('currency').eq('id', householdId).maybeSingle();
  const currency = (data as { currency?: string | null } | null)?.currency;
  return (currency || 'AUD').toUpperCase();
}

/** USD → household currency without rounding the unit price to cents (sub-cent tokens would become 0). */
export function usdUnitPrice(usd: number, currency: string): number {
  const rate = convertQuotedMoney(1_000_000, 'USD', currency) / 1_000_000;
  return Number((usd * rate).toPrecision(8));
}

async function syncWallet(client: SupabaseClient, wallet: WalletRow, currency: string): Promise<WalletSyncResult> {
  let assets: ChainAsset[];
  try {
    assets = await readChainAssets(wallet.chain, wallet.address);
  } catch (err) {
    const message = (err instanceof Error ? err.message : 'Sync failed').slice(0, 200);
    await client.from('finance_crypto_wallets').update({ last_error: message }).eq('id', wallet.id);
    return { walletId: wallet.id, ok: false, assets: 0, error: message };
  }

  const prices = await fetchLlamaPrices(assets.map((a) => a.priceId).filter((id): id is string => Boolean(id)));
  const pricedAt = new Date().toISOString();
  const rows = [];
  for (const asset of assets) {
    const coin = llamaLookup(prices, asset.priceId);
    let units = asset.units;
    if (asset.rawUnits != null) {
      if (coin?.decimals == null) continue;
      units = fromBaseUnits(asset.rawUnits, coin.decimals);
    }
    const usd = asset.usdPrice ?? coin?.price ?? null;
    // Unpriced tokens are almost always airdropped spam; keep native coins regardless.
    if (!asset.native && (usd == null || usd <= 0)) continue;
    if (!asset.native && units <= 0) continue;
    const symbol = (coin?.symbol && asset.symbol.endsWith('…') ? coin.symbol : asset.symbol).toUpperCase().slice(0, 20);
    rows.push({
      household_id: wallet.household_id,
      wallet_id: wallet.id,
      asset_key: asset.assetKey,
      symbol,
      name: asset.name,
      units,
      last_price: usd == null ? null : usdUnitPrice(usd, currency),
      priced_at: usd == null ? null : pricedAt,
    });
  }

  if (rows.length > 0) {
    const { error } = await client
      .from('finance_crypto_wallet_balances')
      .upsert(rows, { onConflict: 'wallet_id,asset_key' });
    if (error) {
      await client.from('finance_crypto_wallets').update({ last_error: error.message.slice(0, 200) }).eq('id', wallet.id);
      return { walletId: wallet.id, ok: false, assets: 0, error: error.message };
    }
  }
  const keep = rows.map((r) => r.asset_key);
  let stale = client.from('finance_crypto_wallet_balances').delete().eq('wallet_id', wallet.id);
  if (keep.length > 0) stale = stale.not('asset_key', 'in', `(${keep.map((k) => `"${k.replace(/"/g, '')}"`).join(',')})`);
  await stale;

  await client
    .from('finance_crypto_wallets')
    .update({ last_synced_at: pricedAt, last_error: null })
    .eq('id', wallet.id);
  return { walletId: wallet.id, ok: true, assets: rows.length };
}

/** POST /crypto/wallets/sync — signed-in owner/admin refreshes some or all household wallets. */
export async function handleCryptoWalletSync(
  request: Request,
  body: { householdId?: unknown; walletIds?: unknown },
): Promise<{ status: number; body: Record<string, unknown> }> {
  const householdId = typeof body.householdId === 'string' ? body.householdId : '';
  if (!householdId) return { status: 400, body: { error: 'householdId is required' } };
  const ids = Array.isArray(body.walletIds) ? body.walletIds.filter((id): id is string => typeof id === 'string') : [];

  // The caller's JWT keeps RLS in charge of who may read and write these rows.
  const client = createUserClient(readBearerToken(request));
  let query = client
    .from('finance_crypto_wallets')
    .select('id, household_id, chain, address')
    .eq('household_id', householdId)
    .limit(MAX_PER_REQUEST);
  if (ids.length > 0) query = query.in('id', ids.slice(0, MAX_PER_REQUEST));
  const { data, error } = await query;
  if (error) return { status: 500, body: { error: error.message } };

  const currency = await householdCurrency(client, householdId);
  const results: WalletSyncResult[] = [];
  for (const wallet of (data ?? []) as WalletRow[]) {
    results.push(await syncWallet(client, wallet, currency));
  }
  return { status: 200, body: { results } };
}

/** GET /crypto/wallets/cron — daily refresh of the least recently synced wallets. */
export async function handleCryptoWalletCron(request: Request): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!cronAuthorized(request)) return { status: 401, body: { error: 'Unauthorized' } };
  if (!isServiceRoleConfigured()) return { status: 200, body: { ok: true, skipped: 'service_role_missing' } };
  const client = createServiceClient();
  const { data, error } = await client
    .from('finance_crypto_wallets')
    .select('id, household_id, chain, address')
    .order('last_synced_at', { ascending: true, nullsFirst: true })
    .limit(CRON_BATCH);
  if (error) return { status: 500, body: { error: error.message } };

  const started = Date.now();
  const currencies = new Map<string, string>();
  let ok = 0;
  let failed = 0;
  for (const wallet of (data ?? []) as WalletRow[]) {
    if (Date.now() - started > 150_000) break; // stay inside the 180s function limit
    let currency = currencies.get(wallet.household_id);
    if (!currency) {
      currency = await householdCurrency(client, wallet.household_id);
      currencies.set(wallet.household_id, currency);
    }
    const result = await syncWallet(client, wallet, currency);
    if (result.ok) ok += 1;
    else failed += 1;
  }
  return { status: 200, body: { ok: true, synced: ok, failed } };
}
