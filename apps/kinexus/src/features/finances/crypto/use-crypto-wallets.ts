import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo } from 'react';

import type { Database } from '@kinexus/db';
import {
  isCryptoChainId,
  normalizeWalletAddress,
  walletAddressMatchesChain,
  walletBalancesTotal,
  type FinanceCryptoWallet,
  type FinanceCryptoWalletBalance,
} from '@kinexus/domain';

import { syncCryptoWallets } from '@/src/features/finances/finance-api';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';
import { useOnline } from '@/src/lib/online';
import { retainPostgresChannel } from '@/src/lib/realtime';
import { supabase } from '@/src/lib/supabase';

type WalletRow = Database['public']['Tables']['finance_crypto_wallets']['Row'];
type BalanceRow = Database['public']['Tables']['finance_crypto_wallet_balances']['Row'];

function walletFromRow(row: WalletRow): FinanceCryptoWallet {
  return {
    id: row.id,
    householdId: row.household_id,
    chain: row.chain,
    address: row.address,
    label: row.label,
    lastSyncedAt: row.last_synced_at,
    lastError: row.last_error,
    createdAt: row.created_at,
  };
}

function balanceFromRow(row: BalanceRow): FinanceCryptoWalletBalance {
  return {
    id: row.id,
    walletId: row.wallet_id,
    assetKey: row.asset_key,
    symbol: row.symbol,
    name: row.name,
    units: Math.max(0, Number(row.units) || 0),
    lastPrice: row.last_price == null ? null : Number(row.last_price),
    pricedAt: row.priced_at,
    hidden: row.hidden,
  };
}

const walletsKey = (householdId: string) => ['finances', 'crypto-wallets', householdId] as const;
const balancesKey = (householdId: string) => ['finances', 'crypto-wallet-balances', householdId] as const;

export type WalletDraft = { address: string; chains: string[]; label: string };

export function useCryptoWallets() {
  const { activeHousehold } = useHousehold();
  const { user } = useAuth();
  const online = useOnline();
  const queryClient = useQueryClient();
  const householdId = activeHousehold?.id ?? null;
  const userId = user && !user.isDevBypass ? user.id : null;
  const ready = Boolean(householdId && supabase && online);

  const walletsQuery = useQuery({
    queryKey: householdId ? walletsKey(householdId) : ['finances', 'crypto-wallets', 'none'],
    enabled: ready,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('finance_crypto_wallets')
        .select('*')
        .eq('household_id', householdId!)
        .order('created_at');
      if (error) throw error;
      return (data ?? []).map(walletFromRow);
    },
  });

  const balancesQuery = useQuery({
    queryKey: householdId ? balancesKey(householdId) : ['finances', 'crypto-wallet-balances', 'none'],
    enabled: ready,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('finance_crypto_wallet_balances')
        .select('*')
        .eq('household_id', householdId!);
      if (error) throw error;
      return (data ?? []).map(balanceFromRow);
    },
  });

  const invalidate = useCallback(async () => {
    if (!householdId) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: walletsKey(householdId) }),
      queryClient.invalidateQueries({ queryKey: balancesKey(householdId) }),
    ]);
  }, [householdId, queryClient]);

  useEffect(() => {
    if (!householdId || !online || !supabase) return;
    const refresh = () => void invalidate();
    return retainPostgresChannel(supabase, `crypto-wallets:${householdId}`, (channel) =>
      channel
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_crypto_wallets', filter: `household_id=eq.${householdId}` }, refresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_crypto_wallet_balances', filter: `household_id=eq.${householdId}` }, refresh),
    );
  }, [householdId, invalidate, online]);

  const syncWallets = useCallback(
    async (walletIds?: string[]) => {
      if (!householdId) throw new Error('Not ready');
      const { results } = await syncCryptoWallets(householdId, walletIds);
      await invalidate();
      const failed = results.filter((r) => !r.ok);
      if (failed.length > 0 && failed.length === results.length) throw new Error(failed[0]!.error ?? 'Sync failed');
      return results;
    },
    [householdId, invalidate],
  );

  const addWallets = useCallback(
    async (draft: WalletDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const address = normalizeWalletAddress(draft.address);
      const chains = draft.chains.filter((c) => isCryptoChainId(c) && walletAddressMatchesChain(address, c));
      if (!address || chains.length === 0) throw new Error('Pick a chain for this address');
      const { data, error } = await supabase
        .from('finance_crypto_wallets')
        .upsert(
          chains.map((chain) => ({
            household_id: householdId,
            created_by: userId,
            chain,
            address,
            label: draft.label.trim() || null,
          })),
          { onConflict: 'household_id,chain,address' },
        )
        .select('id');
      if (error) throw new Error(error.message);
      await invalidate();
      const ids = (data ?? []).map((row) => row.id);
      if (ids.length > 0) await syncWallets(ids);
    },
    [householdId, invalidate, syncWallets, userId],
  );

  const removeWallet = useCallback(
    async (id: string) => {
      if (!supabase) throw new Error('Not ready');
      const { error } = await supabase.from('finance_crypto_wallets').delete().eq('id', id);
      if (error) throw new Error(error.message);
      await invalidate();
    },
    [invalidate],
  );

  /** Renames every chain tracked for the same address, so one wallet keeps one name. */
  const renameWallet = useCallback(
    async (wallet: FinanceCryptoWallet, label: string) => {
      if (!supabase || !householdId) throw new Error('Not ready');
      const { error } = await supabase
        .from('finance_crypto_wallets')
        .update({ label: label.trim() || null })
        .eq('household_id', householdId)
        .eq('address', wallet.address);
      if (error) throw new Error(error.message);
      await invalidate();
    },
    [householdId, invalidate],
  );

  const setBalanceHidden = useCallback(
    async (id: string, hidden: boolean) => {
      if (!supabase) throw new Error('Not ready');
      const { error } = await supabase.from('finance_crypto_wallet_balances').update({ hidden }).eq('id', id);
      if (error) throw new Error(error.message);
      await invalidate();
    },
    [invalidate],
  );

  const wallets = walletsQuery.data ?? [];
  const balances = balancesQuery.data ?? [];
  const total = useMemo(() => walletBalancesTotal(balances), [balances]);

  return {
    wallets,
    balances,
    total,
    loading: walletsQuery.isLoading || balancesQuery.isLoading,
    error: walletsQuery.error ?? balancesQuery.error,
    addWallets,
    removeWallet,
    renameWallet,
    setBalanceHidden,
    syncWallets,
  };
}
