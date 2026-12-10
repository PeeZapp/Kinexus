import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { Linking, Platform } from 'react-native';

import type { Database } from '@kinexus/db';
import type { BankFeed, BankFeedAccount, BankFeedTxn } from '@kinexus/domain';

import {
  disconnectBankFeed,
  pullBankFeedRange,
  startBankFeedConnect,
  syncBankFeeds,
} from '@/src/features/finances/finance-api';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';
import { useOnline } from '@/src/lib/online';
import { retainPostgresChannel } from '@/src/lib/realtime';
import { supabase } from '@/src/lib/supabase';

type FeedRow = Database['public']['Tables']['finance_bank_feeds']['Row'];
type AccountRow = Database['public']['Tables']['finance_bank_feed_accounts']['Row'];
type TxnRow = Database['public']['Tables']['finance_bank_feed_txns']['Row'];

const feedsKey = (householdId: string) => ['finances', 'bank-feeds', householdId] as const;
const accountsKey = (householdId: string) => ['finances', 'bank-feed-accounts', householdId] as const;
const inboxKey = (householdId: string) => ['finances', 'bank-feed-inbox', householdId] as const;

function feedFromRow(row: FeedRow): BankFeed {
  return {
    id: row.id,
    householdId: row.household_id,
    budgetId: row.budget_id,
    connectedBy: row.connected_by,
    grantId: row.grant_id,
    status: row.status,
    statusDetail: row.status_detail,
    lastSyncedAt: row.last_synced_at,
    lastSyncError: row.last_sync_error,
    syncStartDate: row.sync_start_date,
    createdAt: row.created_at,
  };
}

function accountFromRow(row: AccountRow): BankFeedAccount {
  return {
    id: row.id,
    feedId: row.feed_id,
    accountId: row.account_id,
    displayName: row.display_name,
    providerName: row.provider_name,
    maskedNumber: row.masked_number,
    productCategory: row.product_category,
    enabled: row.enabled,
    assetsEnabled: row.assets_enabled,
    financeAccountId: row.finance_account_id ?? null,
    balance: row.balance == null ? null : Number(row.balance),
    balanceUpdatedAt: row.balance_updated_at ?? null,
  };
}

function txnFromRow(row: TxnRow): BankFeedTxn {
  return {
    id: row.id,
    feedId: row.feed_id,
    accountId: row.account_id,
    externalId: row.external_id,
    date: row.txn_date,
    description: row.description,
    merchantKey: row.merchant_key,
    amount: Number(row.amount),
    status: row.status,
    pending: row.pending ?? false,
  };
}

function throwIfError(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

const CHUNK = 200;

export function useBankFeed() {
  const { activeHousehold } = useHousehold();
  const { user } = useAuth();
  const online = useOnline();
  const queryClient = useQueryClient();
  const householdId = activeHousehold?.id ?? null;
  const userId = user && !user.isDevBypass ? user.id : null;
  const ready = Boolean(householdId && supabase && online);

  const feedsQuery = useQuery({
    queryKey: householdId ? feedsKey(householdId) : ['finances', 'bank-feeds', 'none'],
    enabled: ready,
    queryFn: async () => {
      if (!supabase || !householdId) return [] as BankFeed[];
      const { data, error } = await supabase
        .from('finance_bank_feeds')
        .select('*')
        .eq('household_id', householdId)
        .order('created_at');
      throwIfError(error);
      return (data ?? []).map(feedFromRow);
    },
  });

  const accountsQuery = useQuery({
    queryKey: householdId ? accountsKey(householdId) : ['finances', 'bank-feed-accounts', 'none'],
    enabled: ready,
    queryFn: async () => {
      if (!supabase || !householdId) return [] as BankFeedAccount[];
      const { data, error } = await supabase
        .from('finance_bank_feed_accounts')
        .select('*')
        .eq('household_id', householdId)
        .order('display_name');
      throwIfError(error);
      return (data ?? []).map(accountFromRow);
    },
  });

  const inboxQuery = useQuery({
    queryKey: householdId ? inboxKey(householdId) : ['finances', 'bank-feed-inbox', 'none'],
    enabled: ready,
    queryFn: async () => {
      if (!supabase || !householdId) return [] as BankFeedTxn[];
      const { data, error } = await supabase
        .from('finance_bank_feed_txns')
        .select('*')
        .eq('household_id', householdId)
        .eq('status', 'new')
        .order('txn_date', { ascending: false })
        .limit(1000);
      throwIfError(error);
      return (data ?? []).map(txnFromRow);
    },
  });

  const invalidate = useCallback(async () => {
    if (!householdId) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: feedsKey(householdId) }),
      queryClient.invalidateQueries({ queryKey: accountsKey(householdId) }),
      queryClient.invalidateQueries({ queryKey: inboxKey(householdId) }),
      queryClient.invalidateQueries({ queryKey: ['finances', 'accounts', householdId] }),
    ]);
  }, [householdId, queryClient]);

  useEffect(() => {
    if (!householdId || !online || !supabase) return;
    const client = supabase;
    const onChange = () => void invalidate();
    return retainPostgresChannel(client, `bank-feed:${householdId}`, (channel) =>
      channel
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_bank_feeds', filter: `household_id=eq.${householdId}` }, onChange)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'finance_bank_feed_accounts', filter: `household_id=eq.${householdId}` },
          onChange,
        )
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_bank_feed_txns', filter: `household_id=eq.${householdId}` }, onChange),
    );
  }, [householdId, invalidate, online]);

  const connect = useCallback(
    async (budgetId: string, startDate?: string) => {
      if (!householdId) throw new Error('Pick a household first');
      const url = await startBankFeedConnect({ householdId, budgetId, startDate });
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.location.assign(url);
      } else {
        await Linking.openURL(url);
      }
    },
    [householdId],
  );

  const sync = useCallback(async () => {
    if (!householdId) throw new Error('Pick a household first');
    const result = await syncBankFeeds(householdId);
    await invalidate();
    return result.added;
  }, [householdId, invalidate]);

  const pullRange = useCallback(
    async (from: string, to: string) => {
      if (!householdId) throw new Error('Pick a household first');
      const result = await pullBankFeedRange({ householdId, from, to });
      await invalidate();
      return result.added;
    },
    [householdId, invalidate],
  );

  const disconnect = useCallback(
    async (feedId: string) => {
      await disconnectBankFeed(feedId);
      await invalidate();
    },
    [invalidate],
  );

  /** Budget: include or skip this account’s transactions. Does not change Assets. */
  const setAccountEnabled = useCallback(
    async (accountRowId: string, enabled: boolean) => {
      if (!supabase) throw new Error('Not ready');
      const { error } = await supabase.from('finance_bank_feed_accounts').update({ enabled }).eq('id', accountRowId);
      throwIfError(error);
      await invalidate();
      if (enabled && householdId) {
        try {
          await syncBankFeeds(householdId);
          await invalidate();
        } catch {
          // Toggle already saved; the next Budget check can pick up transactions.
        }
      }
    },
    [householdId, invalidate],
  );

  /** Assets: track or stop tracking this account’s balance. Does not change Budget. */
  const setAssetsAccountEnabled = useCallback(
    async (accountRowId: string, assetsEnabled: boolean) => {
      if (!supabase) throw new Error('Not ready');
      const current = (accountsQuery.data ?? []).find((account) => account.id === accountRowId) ?? null;
      const { error } = await supabase
        .from('finance_bank_feed_accounts')
        .update({ assets_enabled: assetsEnabled })
        .eq('id', accountRowId);
      throwIfError(error);
      if (!assetsEnabled && current?.financeAccountId) {
        const { error: deleteError } = await supabase
          .from('finance_accounts')
          .delete()
          .eq('id', current.financeAccountId);
        throwIfError(deleteError);
      }
      await invalidate();
      if (assetsEnabled && householdId) {
        try {
          await syncBankFeeds(householdId);
          await invalidate();
        } catch {
          // Toggle already saved; balance sync can catch up on the next refresh.
        }
      }
    },
    [accountsQuery.data, householdId, invalidate],
  );

  /** Assets only: stop mirroring balances; leave the bank connection and Budget picks alone. */
  const stopAssetsTracking = useCallback(
    async (feedId: string) => {
      if (!supabase) throw new Error('Not ready');
      const linked = (accountsQuery.data ?? []).filter(
        (account) => account.feedId === feedId && account.financeAccountId,
      );
      for (const account of linked) {
        if (!account.financeAccountId) continue;
        const { error } = await supabase.from('finance_accounts').delete().eq('id', account.financeAccountId);
        throwIfError(error);
      }
      const { error } = await supabase
        .from('finance_bank_feed_accounts')
        .update({ assets_enabled: false })
        .eq('feed_id', feedId);
      throwIfError(error);
      await invalidate();
    },
    [accountsQuery.data, invalidate],
  );

  /** Mark inbox rows as reconciled (imported into the budget) or dismissed. */
  const markReconciled = useCallback(
    async (input: { imported: readonly string[]; dismissed: readonly string[] }) => {
      if (!supabase) throw new Error('Not ready');
      const now = new Date().toISOString();
      for (const [status, ids] of [
        ['imported', input.imported],
        ['dismissed', input.dismissed],
      ] as const) {
        for (let i = 0; i < ids.length; i += CHUNK) {
          const { error } = await supabase
            .from('finance_bank_feed_txns')
            .update({ status, reconciled_by: userId, reconciled_at: now })
            .in('id', ids.slice(i, i + CHUNK) as string[]);
          throwIfError(error);
        }
      }
      await invalidate();
    },
    [invalidate, userId],
  );

  return {
    feeds: feedsQuery.data ?? [],
    accounts: accountsQuery.data ?? [],
    inbox: inboxQuery.data ?? [],
    loading: feedsQuery.isLoading,
    myFeed: (feedsQuery.data ?? []).find((feed) => feed.connectedBy === userId) ?? null,
    userId,
    connect,
    sync,
    pullRange,
    disconnect,
    setAccountEnabled,
    setAssetsAccountEnabled,
    stopAssetsTracking,
    markReconciled,
  };
}
