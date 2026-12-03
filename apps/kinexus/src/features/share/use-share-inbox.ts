import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';
import { useOnline } from '@/src/lib/online';
import { supabase } from '@/src/lib/supabase';

export type ShareInboxKind = 'watchlist' | 'readlist';

export type ShareInboxItem = {
  id: string;
  kind: ShareInboxKind;
  listId: string | null;
  url: string | null;
  title: string | null;
  note: string | null;
  createdAt: string;
};

export type ShareInboxDraft = {
  listId: string | null;
  url: string | null;
  title: string | null;
  note: string | null;
};

function inboxKey(householdId: string, kind: ShareInboxKind) {
  return ['share-inbox', householdId, kind] as const;
}

/** Shared links waiting to be matched to a real title on the Watchlist / Readlist. */
export function useShareInbox(kind: ShareInboxKind) {
  const { activeHousehold } = useHousehold();
  const { user } = useAuth();
  const online = useOnline();
  const queryClient = useQueryClient();
  const householdId = activeHousehold?.id ?? null;
  const userId = user && !user.isDevBypass ? user.id : null;
  const ready = Boolean(householdId && supabase && online);

  const query = useQuery({
    queryKey: householdId ? inboxKey(householdId, kind) : ['share-inbox', 'none', kind],
    enabled: ready,
    queryFn: async (): Promise<ShareInboxItem[]> => {
      if (!supabase || !householdId) return [];
      const { data, error } = await supabase
        .from('share_inbox_items')
        .select('*')
        .eq('household_id', householdId)
        .eq('kind', kind)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((row) => ({
        id: row.id,
        kind: row.kind,
        listId: row.list_id,
        url: row.url,
        title: row.title,
        note: row.note,
        createdAt: row.created_at,
      }));
    },
  });

  const add = useCallback(
    async (draft: ShareInboxDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const url = draft.url?.trim() || null;
      const title = draft.title?.trim() || null;
      const note = draft.note?.trim() || null;
      if (!url && !title && !note) throw new Error('Nothing to save');
      const { error } = await supabase.from('share_inbox_items').insert({
        household_id: householdId,
        created_by: userId,
        kind,
        list_id: draft.listId,
        url,
        title,
        note,
      });
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: inboxKey(householdId, kind) });
    },
    [householdId, kind, queryClient, userId],
  );

  const remove = useCallback(
    async (id: string) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const { error } = await supabase.from('share_inbox_items').delete().eq('id', id);
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: inboxKey(householdId, kind) });
    },
    [householdId, kind, queryClient],
  );

  return {
    items: query.data ?? [],
    loading: query.isLoading,
    error: query.error?.message ?? null,
    add,
    remove,
  };
}
