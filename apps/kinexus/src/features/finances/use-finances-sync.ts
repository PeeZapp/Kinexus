import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useRef } from 'react';

import type { Database, Json } from '@kinexus/db';
import {
  formatHolderId,
  holderIdKind,
  isAsxSymbol,
  isCryptoSymbol,
  isMetalKind,
  isMetalUnit,
  parseMetalPremium,
  parseMetalQuantity,
  parseMetalWeight,
  evalMoneyExpression,
  merchantKey,
  nextLinePosition,
  normalizeAnchorMonth,
  normalizeAsxSymbol,
  normalizeCryptoSymbol,
  normalizeBudgetCadence,
  parseMoney,
  canManageFinances,
  missingAutoApplyTxns,
  monthStartIso,
  movedBudgetLinePositions,
  surplusAllocateActions,
  ensureSundryIncomeAction,
  ensureLeftoverCaptureAction,
  SURPLUS_ALLOCATE_MERCHANT_KEY,
  SURPLUS_CAPTURE_NAME,
  SUNDRY_INCOME_NAME,
  appliedCarryByLine,
  carryAccrueActions,
  clampApplyAmount,
  isBudgetSet,
  type ClassifiedStatementTxn,
  type ProposedBudgetLine,
  type StatementAssignment,
  type FinanceAccount,
  type FinanceAccountKind,
  type FinanceBudgetCarry,
  type FinanceBudgetCarryEvent,
  type FinanceBudgetLine,
  type FinanceBudgetLineCadence,
  type FinanceBudgetLineKind,
  type CollectibleCondition,
  type CollectibleKind,
  type CollectibleSource,
  type MetalKind,
  type MetalUnit,
  type MerchantRuleDraft,
  type RepeatCycle,
  type ShareImportResult,
} from '@kinexus/domain';

import { accountFromRow, budgetFromRow, carryEventFromRow, carryFromRow, collectibleFromRow, cryptoHoldingFromRow, holdingFromRow, lineFromRow, metalHoldingFromRow, portfolioFromRow, txnFromRow } from '@/src/features/finances/mappers';
import { fetchCryptoQuotes, fetchMetalQuotes, fetchShareQuotes } from '@/src/features/finances/finance-api';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';
import { useOnline } from '@/src/lib/online';
import { retainPostgresChannel } from '@/src/lib/realtime';
import { supabase } from '@/src/lib/supabase';

function accountsKey(householdId: string) {
  return ['finances', 'accounts', householdId] as const;
}
function budgetKey(householdId: string) {
  return ['finances', 'budget', householdId] as const;
}
function linesKey(householdId: string) {
  return ['finances', 'lines', householdId] as const;
}
function txnsKey(householdId: string) {
  return ['finances', 'txns', householdId] as const;
}
function carryKey(householdId: string) {
  return ['finances', 'carry', householdId] as const;
}
function carryEventsKey(householdId: string) {
  return ['finances', 'carry-events', householdId] as const;
}

function money2(value: number): number {
  return Math.round(value * 100) / 100;
}
function portfoliosKey(householdId: string) {
  return ['finances', 'portfolios', householdId] as const;
}
function holdingsKey(householdId: string) {
  return ['finances', 'holdings', householdId] as const;
}
function cryptoHoldingsKey(householdId: string) {
  return ['finances', 'crypto-holdings', householdId] as const;
}
function metalHoldingsKey(householdId: string) {
  return ['finances', 'metal-holdings', householdId] as const;
}
function collectiblesKey(householdId: string) {
  return ['finances', 'collectibles', householdId] as const;
}

function throwIfError(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

const TXN_CHUNK = 250;

async function insertTxnRows(rows: Database['public']['Tables']['finance_budget_txns']['Insert'][]): Promise<void> {
  if (!supabase || rows.length === 0) return;
  for (let i = 0; i < rows.length; i += TXN_CHUNK) {
    const { error } = await supabase.from('finance_budget_txns').insert(rows.slice(i, i + TXN_CHUNK));
    throwIfError(error);
  }
}

async function fetchBudgetTxns(budgetId: string) {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('finance_budget_txns')
    .select('*')
    .eq('budget_id', budgetId)
    .order('txn_date', { ascending: false });
  throwIfError(error);
  return (data ?? []).map(txnFromRow);
}

export function actionErrorMessage(err: unknown, fallback = 'Could not save that'): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string' && err.message) {
    return err.message;
  }
  return fallback;
}

export type AccountDraft = {
  name: string;
  kind: FinanceAccountKind;
  institution?: string;
  value?: string;
  notes?: string;
};

export type BudgetLineDraft = {
  id?: string;
  kind: FinanceBudgetLineKind;
  name: string;
  planned?: string;
  cadence?: FinanceBudgetLineCadence;
  anchorMonth?: number;
  parentId?: string | null;
  autoApply?: boolean;
  captureSurplus?: boolean;
  /** Pay/bill cycle (weekly, fortnightly…). Undefined = leave as is; null = clear. */
  repeatCycle?: RepeatCycle | null;
  repeatAnchorDate?: string | null;
  /** Bill amount changes each time (power, water): never post the planned amount. */
  amountVaries?: boolean;
  isBill?: boolean;
};

export type GuidedSetupResult = {
  drafts: BudgetLineDraft[];
  rules: readonly MerchantRuleDraft[];
  trackingStartDate: string;
};

function cadenceColumns(draft: Pick<BudgetLineDraft, 'cadence' | 'anchorMonth'>): {
  cadence: FinanceBudgetLineCadence;
  anchor_month: number;
} {
  const cadence = normalizeBudgetCadence(draft.cadence);
  return {
    cadence,
    anchor_month: cadence === 'monthly' ? 1 : normalizeAnchorMonth(draft.anchorMonth),
  };
}

function lineWriteColumns(draft: BudgetLineDraft) {
  const captureSurplus = Boolean(draft.captureSurplus) && draft.kind === 'expense' && !draft.parentId;
  const repeat =
    draft.repeatCycle === undefined
      ? {}
      : draft.repeatCycle && draft.repeatAnchorDate
        ? { repeat_cycle: draft.repeatCycle, repeat_anchor_date: draft.repeatAnchorDate }
        : { repeat_cycle: null, repeat_anchor_date: null };
  return {
    ...cadenceColumns(draft),
    parent_id: captureSurplus ? null : draft.parentId ?? null,
    auto_apply: captureSurplus ? false : Boolean(draft.autoApply),
    capture_surplus: captureSurplus,
    ...repeat,
  };
}

function asLine(
  partial: Omit<FinanceBudgetLine, 'planned' | 'spent' | 'position' | 'cadence' | 'anchorMonth' | 'parentId' | 'autoApply' | 'autoAppliedMonth' | 'captureSurplus'> &
    Partial<FinanceBudgetLine>,
): FinanceBudgetLine {
  return {
    planned: 0,
    spent: 0,
    position: 0,
    cadence: 'monthly',
    anchorMonth: 1,
    parentId: null,
    autoApply: false,
    autoAppliedMonth: null,
    captureSurplus: false,
    ...partial,
  };
}

export type BudgetEntryDraft = {
  description: string;
  amount: string;
  date?: string;
  /** Expense spend (default), expense return/refund, or income credit. */
  entryKind?: 'spend' | 'return' | 'income';
};

export type PortfolioDraft = {
  name: string;
  broker?: string;
  holderId?: string;
  postcode?: string;
  notes?: string;
};

export type HoldingDraft = {
  symbol: string;
  units?: string;
  costPerUnit?: string;
  name?: string;
};

export type CryptoHoldingDraft = {
  symbol: string;
  units?: string;
  costPerUnit?: string;
  name?: string;
};

export type MetalHoldingDraft = {
  metal: MetalKind;
  weight?: string;
  quantity?: string;
  unit: MetalUnit;
  costPerUnit?: string;
  premiumPercent?: string;
  name?: string;
};

export type CollectibleDraft = {
  name: string;
  kind: CollectibleKind;
  condition: CollectibleCondition;
  quantity?: string;
  catalogId?: string;
  source?: CollectibleSource;
  sourceUrl?: string;
  imageUrl?: string;
  purchasedValue?: string;
  marketValue?: string;
  notes?: string;
  valuedAt?: string | null;
};

async function fetchAccounts(householdId: string): Promise<FinanceAccount[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('finance_accounts')
    .select('*')
    .eq('household_id', householdId)
    .order('name');
  if (error) throw error;
  return (data ?? []).map(accountFromRow);
}

async function fetchPortfolios(householdId: string) {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('finance_share_portfolios')
    .select('*')
    .eq('household_id', householdId)
    .order('name');
  if (error) throw error;
  return (data ?? []).map(portfolioFromRow);
}

async function fetchHoldings(householdId: string) {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('finance_share_holdings')
    .select('*')
    .eq('household_id', householdId)
    .order('symbol');
  if (error) throw error;
  return (data ?? []).map(holdingFromRow);
}

async function fetchCryptoHoldings(householdId: string) {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('finance_crypto_holdings')
    .select('*')
    .eq('household_id', householdId)
    .order('symbol');
  if (error) throw error;
  return (data ?? []).map(cryptoHoldingFromRow);
}

async function fetchMetalHoldings(householdId: string) {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('finance_metal_holdings')
    .select('*')
    .eq('household_id', householdId)
    .order('metal');
  if (error) throw error;
  return (data ?? []).map(metalHoldingFromRow);
}

async function fetchCollectibles(householdId: string) {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('finance_collectibles')
    .select('*')
    .eq('household_id', householdId)
    .order('name');
  if (error) throw error;
  return (data ?? []).map(collectibleFromRow);
}

export function useFinancesSync() {
  const { activeHousehold, role } = useHousehold();
  const { user } = useAuth();
  const online = useOnline();
  const queryClient = useQueryClient();
  const householdId = activeHousehold?.id ?? null;
  const userId = user && !user.isDevBypass ? user.id : null;
  const currency = activeHousehold?.currency || 'AUD';
  const ready = Boolean(householdId && supabase && online);
  const autoApplyBusy = useRef(false);
  const carryAccrueInFlight = useRef(false);

  const accountsQuery = useQuery({
    queryKey: householdId ? accountsKey(householdId) : ['finances', 'accounts', 'none'],
    enabled: ready,
    queryFn: () => fetchAccounts(householdId!),
  });

  const budgetQuery = useQuery({
    queryKey: householdId ? budgetKey(householdId) : ['finances', 'budget', 'none'],
    enabled: ready,
    queryFn: async () => {
      if (!supabase || !householdId) return null;
      const { data: id, error } = await supabase.rpc('ensure_finance_budget', {
        p_household_id: householdId,
      });
      if (error) throw error;
      const { data, error: fetchError } = await supabase.from('finance_budgets').select('*').eq('id', id).maybeSingle();
      if (fetchError) throw fetchError;
      return data ? budgetFromRow(data) : null;
    },
  });

  const linesQuery = useQuery({
    queryKey: householdId ? linesKey(householdId) : ['finances', 'lines', 'none'],
    enabled: ready && Boolean(budgetQuery.data?.id),
    queryFn: async () => {
      if (!supabase || !householdId || !budgetQuery.data) return [];
      const { data, error } = await supabase
        .from('finance_budget_lines')
        .select('*')
        .eq('budget_id', budgetQuery.data.id)
        .order('position');
      if (error) throw error;
      return (data ?? []).map(lineFromRow);
    },
  });

  const txnsQuery = useQuery({
    queryKey: householdId ? txnsKey(householdId) : ['finances', 'txns', 'none'],
    enabled: ready && Boolean(budgetQuery.data?.id),
    queryFn: async () => {
      if (!budgetQuery.data) return [];
      return fetchBudgetTxns(budgetQuery.data.id);
    },
  });

  const carryQuery = useQuery({
    queryKey: householdId ? carryKey(householdId) : ['finances', 'carry', 'none'],
    enabled: ready && Boolean(budgetQuery.data?.id),
    queryFn: async () => {
      if (!supabase || !householdId || !budgetQuery.data) return [] as FinanceBudgetCarry[];
      const { data, error } = await supabase
        .from('finance_budget_carry')
        .select('*')
        .eq('budget_id', budgetQuery.data.id);
      if (error) throw error;
      return (data ?? []).map(carryFromRow);
    },
  });

  const carryEventsQuery = useQuery({
    queryKey: householdId ? carryEventsKey(householdId) : ['finances', 'carry-events', 'none'],
    enabled: ready && Boolean(budgetQuery.data?.id),
    queryFn: async () => {
      if (!supabase || !householdId || !budgetQuery.data) return [] as FinanceBudgetCarryEvent[];
      const { data, error } = await supabase
        .from('finance_budget_carry_events')
        .select('*')
        .eq('budget_id', budgetQuery.data.id)
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []).map(carryEventFromRow);
    },
  });

  // A live bank feed brings in real charges, so direct debits never post the planned amount.
  const bankFeedActiveQuery = useQuery({
    queryKey: householdId ? ['finances', 'bank-feed-active', householdId] : ['finances', 'bank-feed-active', 'none'],
    enabled: ready,
    queryFn: async () => {
      if (!supabase || !householdId) return false;
      const { data, error } = await supabase
        .from('finance_bank_feeds')
        .select('id')
        .eq('household_id', householdId)
        .eq('status', 'active')
        .limit(1);
      throwIfError(error);
      return (data ?? []).length > 0;
    },
  });
  const bankFeedActive = bankFeedActiveQuery.data ?? false;

  const portfoliosQuery = useQuery({
    queryKey: householdId ? portfoliosKey(householdId) : ['finances', 'portfolios', 'none'],
    enabled: ready,
    queryFn: () => fetchPortfolios(householdId!),
  });

  const holdingsQuery = useQuery({
    queryKey: householdId ? holdingsKey(householdId) : ['finances', 'holdings', 'none'],
    enabled: ready,
    queryFn: () => fetchHoldings(householdId!),
  });

  const cryptoHoldingsQuery = useQuery({
    queryKey: householdId ? cryptoHoldingsKey(householdId) : ['finances', 'crypto-holdings', 'none'],
    enabled: ready,
    queryFn: () => fetchCryptoHoldings(householdId!),
  });

  const metalHoldingsQuery = useQuery({
    queryKey: householdId ? metalHoldingsKey(householdId) : ['finances', 'metal-holdings', 'none'],
    enabled: ready,
    queryFn: () => fetchMetalHoldings(householdId!),
  });

  const collectiblesQuery = useQuery({
    queryKey: householdId ? collectiblesKey(householdId) : ['finances', 'collectibles', 'none'],
    enabled: ready,
    queryFn: () => fetchCollectibles(householdId!),
  });

  useEffect(() => {
    if (!householdId || !online || !supabase) return;
    const client = supabase;
    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: accountsKey(householdId) });
      void queryClient.invalidateQueries({ queryKey: ['finances', 'budget', householdId] });
      void queryClient.invalidateQueries({ queryKey: ['finances', 'lines', householdId] });
      void queryClient.invalidateQueries({ queryKey: ['finances', 'txns', householdId] });
      void queryClient.invalidateQueries({ queryKey: carryKey(householdId) });
      void queryClient.invalidateQueries({ queryKey: carryEventsKey(householdId) });
      void queryClient.invalidateQueries({ queryKey: portfoliosKey(householdId) });
      void queryClient.invalidateQueries({ queryKey: holdingsKey(householdId) });
      void queryClient.invalidateQueries({ queryKey: cryptoHoldingsKey(householdId) });
      void queryClient.invalidateQueries({ queryKey: metalHoldingsKey(householdId) });
      void queryClient.invalidateQueries({ queryKey: collectiblesKey(householdId) });
    };
    return retainPostgresChannel(client, `finances-sync:${householdId}`, (channel) =>
      channel
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_accounts', filter: `household_id=eq.${householdId}` }, invalidate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_budgets', filter: `household_id=eq.${householdId}` }, invalidate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_budget_lines', filter: `household_id=eq.${householdId}` }, invalidate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_budget_txns', filter: `household_id=eq.${householdId}` }, invalidate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_budget_carry', filter: `household_id=eq.${householdId}` }, invalidate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_budget_carry_events', filter: `household_id=eq.${householdId}` }, invalidate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_share_portfolios', filter: `household_id=eq.${householdId}` }, invalidate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_share_holdings', filter: `household_id=eq.${householdId}` }, invalidate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_crypto_holdings', filter: `household_id=eq.${householdId}` }, invalidate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_metal_holdings', filter: `household_id=eq.${householdId}` }, invalidate)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_collectibles', filter: `household_id=eq.${householdId}` }, invalidate),
    );
  }, [householdId, online, queryClient]);

  const createAccount = useCallback(
    async (draft: AccountDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const name = draft.name.trim();
      if (!name) throw new Error('Give this account a name');
      const value = parseMoney(draft.value) ?? 0;
      if (value < 0) throw new Error('Value cannot be negative');
      const { error } = await supabase.from('finance_accounts').insert({
        id: Crypto.randomUUID(),
        household_id: householdId,
        created_by: userId,
        name,
        kind: draft.kind,
        institution: draft.institution?.trim() || null,
        value,
        notes: draft.notes?.trim() || null,
      });
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: accountsKey(householdId) });
    },
    [householdId, queryClient, userId],
  );

  const updateAccount = useCallback(
    async (id: string, draft: AccountDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const name = draft.name.trim();
      if (!name) throw new Error('Give this account a name');
      const value = parseMoney(draft.value) ?? 0;
      if (value < 0) throw new Error('Value cannot be negative');
      const patch: Database['public']['Tables']['finance_accounts']['Update'] = {
        name,
        kind: draft.kind,
        institution: draft.institution?.trim() || null,
        value,
        notes: draft.notes?.trim() || null,
      };
      const { error } = await supabase.from('finance_accounts').update(patch).eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: accountsKey(householdId) });
    },
    [householdId, queryClient],
  );

  const deleteAccount = useCallback(
    async (id: string) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const { error } = await supabase.from('finance_accounts').delete().eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: accountsKey(householdId) });
    },
    [householdId, queryClient],
  );

  const createLine = useCallback(
    async (draft: BudgetLineDraft) => {
      if (!householdId || !supabase || !budgetQuery.data) throw new Error('Not ready');
      const name = draft.name.trim();
      if (!name) throw new Error('Give this line a name');
      const lines = linesQuery.data ?? [];
      const parent = draft.parentId ? lines.find((item) => item.id === draft.parentId) : null;
      if (draft.parentId && !parent) throw new Error('That category is gone');
      if (parent?.parentId) throw new Error('Subcategories cannot have their own subcategories');
      const kind = parent?.kind ?? draft.kind;
      const columns = lineWriteColumns({ ...draft, kind, parentId: parent?.id ?? null });
      if (columns.capture_surplus) {
        const currentCapture = lines.find((item) => item.captureSurplus);
        if (currentCapture) {
          const { error: clearError } = await supabase
            .from('finance_budget_lines')
            .update({ capture_surplus: false })
            .eq('id', currentCapture.id);
          throwIfError(clearError);
        }
      }
      const { error } = await supabase.from('finance_budget_lines').insert({
        id: Crypto.randomUUID(),
        household_id: householdId,
        budget_id: budgetQuery.data.id,
        kind,
        name,
        planned: parseMoney(draft.planned) ?? 0,
        spent: 0,
        position: nextLinePosition(lines, kind),
        ...columns,
      });
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: linesKey(householdId) });
    },
    [budgetQuery.data, householdId, linesQuery.data, queryClient],
  );

  const updateLine = useCallback(
    async (id: string, draft: BudgetLineDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const name = draft.name.trim();
      if (!name) throw new Error('Give this line a name');
      const lines = linesQuery.data ?? [];
      const current = lines.find((item) => item.id === id);
      if (!current) throw new Error('That line is gone');
      const parent = draft.parentId ? lines.find((item) => item.id === draft.parentId) : null;
      if (draft.parentId && !parent) throw new Error('That category is gone');
      if (parent?.parentId) throw new Error('Subcategories cannot have their own subcategories');
      if (parent && lines.some((item) => item.parentId === id)) {
        throw new Error('Move or remove subcategories before nesting this one');
      }
      const kind = parent?.kind ?? draft.kind;
      const columns = lineWriteColumns({ ...draft, kind, parentId: parent?.id ?? null });
      if (columns.capture_surplus) {
        const currentCapture = lines.find((item) => item.captureSurplus && item.id !== id);
        if (currentCapture) {
          const { error: clearError } = await supabase
            .from('finance_budget_lines')
            .update({ capture_surplus: false })
            .eq('id', currentCapture.id);
          throwIfError(clearError);
        }
      }
      const { error } = await supabase
        .from('finance_budget_lines')
        .update({
          kind,
          name,
          planned: parseMoney(draft.planned) ?? 0,
          ...columns,
        })
        .eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: linesKey(householdId) });
    },
    [householdId, linesQuery.data, queryClient],
  );

  const deleteLine = useCallback(
    async (id: string) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const lines = linesQuery.data ?? [];
      const current = lines.find((line) => line.id === id);
      if (!current) throw new Error('That line is gone');
      const removing = [current, ...lines.filter((line) => line.parentId === id)];
      const leftoverName = current.kind === 'income' ? SUNDRY_INCOME_NAME : 'Other';
      const isFallback = current.name.trim().toLowerCase() === leftoverName.toLowerCase() && !current.parentId;
      const remaining = lines.filter((line) => !removing.some((item) => item.id === line.id));
      for (const item of removing) {
        const { error: surplusError } = await supabase
          .from('finance_budget_txns')
          .delete()
          .eq('line_id', item.id)
          .eq('merchant_key', SURPLUS_ALLOCATE_MERCHANT_KEY);
        throwIfError(surplusError);
      }
      let fallback = remaining.find(
        (line) => line.kind === current.kind && !line.parentId && line.name.trim().toLowerCase() === leftoverName.toLowerCase(),
      );
      if (isFallback) {
        for (const item of removing) {
          const { error: ignoreError } = await supabase
            .from('finance_budget_txns')
            .update({ line_id: null, ignored: true })
            .eq('line_id', item.id);
          throwIfError(ignoreError);
        }
      } else {
        if (!fallback && budgetQuery.data) {
          const fallbackId = Crypto.randomUUID();
          const position = nextLinePosition(remaining, current.kind);
          const { error: insertError } = await supabase.from('finance_budget_lines').insert({
            id: fallbackId,
            household_id: householdId,
            budget_id: budgetQuery.data.id,
            kind: current.kind,
            name: leftoverName,
            planned: 0,
            spent: 0,
            position,
            cadence: 'monthly',
            anchor_month: 1,
            parent_id: null,
            auto_apply: false,
            capture_surplus: false,
          });
          throwIfError(insertError);
          fallback = asLine({
            id: fallbackId,
            householdId,
            budgetId: budgetQuery.data.id,
            kind: current.kind,
            name: leftoverName,
            position,
          });
          remaining.push(fallback);
        }
        if (fallback) {
          for (const item of removing) {
            const { error: moveError } = await supabase
              .from('finance_budget_txns')
              .update({ line_id: fallback.id, ignored: false })
              .eq('line_id', item.id);
            throwIfError(moveError);
          }
        }
      }
      for (const item of removing.filter((line) => line.parentId === id)) {
        const { error } = await supabase.from('finance_budget_lines').delete().eq('id', item.id);
        throwIfError(error);
      }
      const { error } = await supabase.from('finance_budget_lines').delete().eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: linesKey(householdId) });
      await queryClient.invalidateQueries({ queryKey: txnsKey(householdId) });
    },
    [budgetQuery.data, householdId, linesQuery.data, queryClient],
  );

  const markBudgetSet = useCallback(
    async (budgetId: string) => {
      if (!supabase) return;
      const { error } = await supabase
        .from('finance_budgets')
        .update({ setup_completed_at: new Date().toISOString() })
        .eq('id', budgetId)
        .is('setup_completed_at', null);
      throwIfError(error);
    },
    [],
  );

  const moveLine = useCallback(
    async (id: string, direction: -1 | 1, amongIds?: readonly string[]) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const patches = movedBudgetLinePositions(linesQuery.data ?? [], id, direction, amongIds);
      if (patches.length === 0) return;
      queryClient.setQueryData(linesKey(householdId), (current: FinanceBudgetLine[] | undefined) => {
        if (!current) return current;
        const next = new Map(patches.map((patch) => [patch.id, patch.position]));
        return current.map((line) => (next.has(line.id) ? { ...line, position: next.get(line.id)! } : line));
      });
      try {
        for (const patch of patches) {
          const { error } = await supabase.from('finance_budget_lines').update({ position: patch.position }).eq('id', patch.id);
          throwIfError(error);
        }
      } finally {
        await queryClient.invalidateQueries({ queryKey: linesKey(householdId) });
      }
    },
    [householdId, linesQuery.data, queryClient],
  );

  const saveBudgetPlan = useCallback(
    async (drafts: readonly BudgetLineDraft[]) => {
      if (!householdId || !supabase || !budgetQuery.data) throw new Error('Not ready');
      const budgetId = budgetQuery.data.id;
      const named = drafts
        .map((draft) => {
          const cadence = cadenceColumns(draft);
          return {
            id: draft.id,
            kind: draft.kind,
            name: draft.name.trim(),
            planned: Math.max(0, parseMoney(draft.planned) ?? 0),
            cadence: cadence.cadence,
            anchorMonth: cadence.anchor_month,
            parentId: draft.parentId ?? null,
            autoApply: Boolean(draft.autoApply),
            captureSurplus: Boolean(draft.captureSurplus) && draft.kind === 'expense' && !draft.parentId,
            repeat:
              draft.repeatCycle === undefined
                ? undefined
                : {
                    repeat_cycle: draft.repeatCycle && draft.repeatAnchorDate ? draft.repeatCycle : null,
                    repeat_anchor_date: draft.repeatCycle && draft.repeatAnchorDate ? draft.repeatAnchorDate : null,
                  },
            amountVaries: draft.amountVaries,
            isBill: draft.isBill,
          };
        })
        .filter((draft) => draft.name);
      const captureIndex = [...named].reverse().findIndex((draft) => draft.captureSurplus);
      const keepCapture = captureIndex < 0 ? -1 : named.length - 1 - captureIndex;
      const exclusive = named.map((draft, index) => {
        const captureSurplus = index === keepCapture;
        return {
          ...draft,
          captureSurplus,
          autoApply: captureSurplus ? false : draft.autoApply,
          parentId: captureSurplus ? null : draft.parentId,
        };
      });
      const counts = new Map<string, number>();
      const prepared = exclusive.map((draft) => {
        const key = `${draft.kind}:${draft.parentId ?? ''}`;
        const position = counts.get(key) ?? 0;
        counts.set(key, position + 1);
        return { ...draft, position };
      });
      prepared.sort(
        (a, b) =>
          Number(Boolean(a.parentId)) - Number(Boolean(b.parentId)) ||
          Number(a.captureSurplus) - Number(b.captureSurplus),
      );
      if (prepared.length === 0) throw new Error('Add at least one category');
      const existing = [...(linesQuery.data ?? [])];
      const currentCapture = existing.find((line) => line.captureSurplus);
      if (currentCapture) {
        const { error: clearError } = await supabase
          .from('finance_budget_lines')
          .update({ capture_surplus: false })
          .eq('id', currentCapture.id);
        throwIfError(clearError);
        currentCapture.captureSurplus = false;
      }
      const used = new Set<string>();
      // Draft id -> saved line id (a draft can match an existing line by name).
      const resolved = new Map<string, string>();
      for (const raw of prepared) {
        const draft = { ...raw, parentId: raw.parentId ? resolved.get(raw.parentId) ?? raw.parentId : null };
        const extra = {
          ...(draft.repeat ?? {}),
          ...(draft.amountVaries === undefined ? {} : { amount_varies: draft.amountVaries }),
          ...(draft.isBill === undefined ? {} : { is_bill: draft.isBill }),
        };
        const match =
          (draft.id ? existing.find((line) => line.id === draft.id && !used.has(line.id)) : undefined) ??
          existing.find(
            (line) =>
              !used.has(line.id) &&
              line.kind === draft.kind &&
              line.parentId === draft.parentId &&
              line.name.trim().toLowerCase() === draft.name.toLowerCase(),
          );
        if (match) {
          used.add(match.id);
          if (draft.id) resolved.set(draft.id, match.id);
          if (
            Object.keys(extra).length > 0 ||
            match.kind !== draft.kind ||
            match.name !== draft.name ||
            match.planned !== draft.planned ||
            match.cadence !== draft.cadence ||
            match.anchorMonth !== draft.anchorMonth ||
            match.parentId !== draft.parentId ||
            match.autoApply !== draft.autoApply ||
            match.captureSurplus !== draft.captureSurplus ||
            match.position !== draft.position
          ) {
            const { error } = await supabase
              .from('finance_budget_lines')
              .update({
                kind: draft.kind,
                name: draft.name,
                planned: draft.planned,
                cadence: draft.cadence,
                anchor_month: draft.anchorMonth,
                parent_id: draft.parentId,
                auto_apply: draft.autoApply,
                capture_surplus: draft.captureSurplus,
                position: draft.position,
                ...extra,
              })
              .eq('id', match.id);
            throwIfError(error);
            match.kind = draft.kind;
            match.name = draft.name;
            match.planned = draft.planned;
            match.cadence = draft.cadence;
            match.anchorMonth = draft.anchorMonth;
            match.parentId = draft.parentId;
            match.autoApply = draft.autoApply;
            match.captureSurplus = draft.captureSurplus;
            match.position = draft.position;
          }
          continue;
        }
        const id = draft.id ?? Crypto.randomUUID();
        const { error } = await supabase.from('finance_budget_lines').insert({
          id,
          household_id: householdId,
          budget_id: budgetId,
          kind: draft.kind,
          name: draft.name,
          planned: draft.planned,
          spent: 0,
          position: draft.position,
          cadence: draft.cadence,
          anchor_month: draft.anchorMonth,
          parent_id: draft.parentId,
          auto_apply: draft.autoApply,
          capture_surplus: draft.captureSurplus,
          ...extra,
        });
        throwIfError(error);
        if (draft.id) resolved.set(draft.id, id);
        existing.push(
          asLine({
            id,
            householdId,
            budgetId,
            kind: draft.kind,
            name: draft.name,
            planned: draft.planned,
            position: draft.position,
            cadence: draft.cadence,
            anchorMonth: draft.anchorMonth,
            parentId: draft.parentId,
            autoApply: draft.autoApply,
            captureSurplus: draft.captureSurplus,
          }),
        );
        used.add(id);
      }
      const unused = existing.filter((line) => !used.has(line.id));
      for (const line of [...unused.filter((item) => item.parentId), ...unused.filter((item) => !item.parentId)]) {
        const { error } = await supabase.from('finance_budget_txns').update({ line_id: null, ignored: true }).eq('line_id', line.id);
        throwIfError(error);
        const { error: deleteError } = await supabase.from('finance_budget_lines').delete().eq('id', line.id);
        throwIfError(deleteError);
      }
      await markBudgetSet(budgetId);
      await queryClient.invalidateQueries({ queryKey: budgetKey(householdId) });
      await queryClient.invalidateQueries({ queryKey: linesKey(householdId) });
      await queryClient.invalidateQueries({ queryKey: txnsKey(householdId) });
    },
    [budgetQuery.data, householdId, linesQuery.data, markBudgetSet, queryClient],
  );

  /**
   * Edit budget saves: every changed or new line in one upsert (parents first), then
   * removals one by one so their spending moves to "Other".
   */
  const saveLineEdits = useCallback(
    async (input: { upserts: readonly FinanceBudgetLine[]; deletes: readonly string[] }) => {
      if (!householdId || !supabase || !budgetQuery.data) throw new Error('Not ready');
      const budgetId = budgetQuery.data.id;
      const rows = [...input.upserts]
        .sort((a, b) => Number(Boolean(a.parentId)) - Number(Boolean(b.parentId)))
        .map((line) => ({
          id: line.id,
          household_id: householdId,
          budget_id: budgetId,
          kind: line.kind,
          name: line.name.trim() || 'Untitled',
          planned: Math.max(0, money2(line.planned)),
          spent: line.spent ?? 0,
          position: line.position,
          cadence: line.cadence,
          anchor_month: line.cadence === 'monthly' ? 1 : normalizeAnchorMonth(line.anchorMonth),
          parent_id: line.parentId,
          auto_apply: line.captureSurplus ? false : line.autoApply,
          auto_applied_month: line.autoAppliedMonth,
          capture_surplus: line.captureSurplus,
          repeat_cycle: line.repeatCycle && line.repeatAnchorDate ? line.repeatCycle : null,
          repeat_anchor_date: line.repeatCycle && line.repeatAnchorDate ? line.repeatAnchorDate : null,
          amount_varies: Boolean(line.amountVaries),
          is_bill: Boolean(line.isBill),
        }));
      if (rows.length > 0) {
        const { error } = await supabase.from('finance_budget_lines').upsert(rows, { onConflict: 'id' });
        throwIfError(error);
      }
      await queryClient.invalidateQueries({ queryKey: linesKey(householdId) });
      for (const id of input.deletes) await deleteLine(id);
    },
    [budgetQuery.data, deleteLine, householdId, queryClient],
  );

  /** Shop rules: change where a shop goes, ignore it, or forget it. */
  const saveMerchantRules = useCallback(
    async (input: { upserts: readonly MerchantRuleDraft[]; deletes: readonly string[] }) => {
      if (!householdId || !supabase || !budgetQuery.data) throw new Error('Not ready');
      const budgetId = budgetQuery.data.id;
      if (input.upserts.length > 0) {
        const { error } = await supabase.from('finance_budget_merchant_rules').upsert(
          input.upserts.map((rule) => ({
            household_id: householdId,
            budget_id: budgetId,
            merchant_key: rule.merchantKey,
            action: rule.action,
            line_id: rule.action === 'assign' ? rule.lineId : null,
          })),
          { onConflict: 'budget_id,merchant_key' },
        );
        throwIfError(error);
      }
      if (input.deletes.length > 0) {
        const { error } = await supabase
          .from('finance_budget_merchant_rules')
          .delete()
          .eq('budget_id', budgetId)
          .in('merchant_key', input.deletes as string[]);
        throwIfError(error);
      }
    },
    [budgetQuery.data, householdId],
  );

  /** Remember where the setup wizard is, so it survives the bank redirect or closing. */
  const saveSetupProgress = useCallback(
    async (step: string | null, state: Json) => {
      if (!supabase || !budgetQuery.data) return;
      const { error } = await supabase
        .from('finance_budgets')
        .update({ setup_step: step, setup_state: state })
        .eq('id', budgetQuery.data.id);
      throwIfError(error);
    },
    [budgetQuery.data],
  );

  /** Saves the wizard's categories, amounts and bills, then its shop rules. */
  const completeGuidedSetup = useCallback(
    async (result: GuidedSetupResult) => {
      if (!householdId || !supabase || !budgetQuery.data) throw new Error('Not ready');
      const budgetId = budgetQuery.data.id;
      await saveBudgetPlan(result.drafts);
      const rules = new Map<string, MerchantRuleDraft>();
      for (const rule of result.rules) if (!rules.has(rule.merchantKey)) rules.set(rule.merchantKey, rule);
      const rows = [...rules.values()].map((rule) => ({
        household_id: householdId,
        budget_id: budgetId,
        merchant_key: rule.merchantKey,
        action: rule.action,
        line_id: rule.action === 'assign' ? rule.lineId : null,
      }));
      for (let i = 0; i < rows.length; i += TXN_CHUNK) {
        const { error } = await supabase
          .from('finance_budget_merchant_rules')
          .upsert(rows.slice(i, i + TXN_CHUNK), { onConflict: 'budget_id,merchant_key' });
        throwIfError(error);
      }
      const { error } = await supabase
        .from('finance_budgets')
        .update({ tracking_start_date: result.trackingStartDate, setup_step: null, setup_state: {} })
        .eq('id', budgetId);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: budgetKey(householdId) });
    },
    [budgetQuery.data, householdId, queryClient, saveBudgetPlan],
  );

  const createTxn = useCallback(
    async (lineId: string, draft: BudgetEntryDraft, monthStart: string) => {
      if (!householdId || !supabase || !budgetQuery.data) throw new Error('Not ready');
      const line = (linesQuery.data ?? []).find((item) => item.id === lineId);
      if (!line) throw new Error('That category is gone');
      const description = draft.description.trim();
      if (!description) throw new Error('Say what this is for');
      const amount = evalMoneyExpression(draft.amount);
      if (amount == null || amount <= 0) throw new Error('Enter an amount');
      const date = (draft.date?.trim() || monthStart).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Pick a date');
      const entryKind = draft.entryKind ?? (line.kind === 'income' ? 'income' : 'spend');
      if (entryKind === 'return' && line.kind !== 'expense') {
        throw new Error('Returns go back into an expense category');
      }
      if (entryKind === 'income' && line.kind !== 'income') {
        throw new Error('Pick an income category for money in');
      }
      // Income and returns are positive; spend is negative.
      const signed = entryKind === 'spend' ? -amount : amount;
      const { error } = await supabase.from('finance_budget_txns').insert({
        id: Crypto.randomUUID(),
        household_id: householdId,
        budget_id: budgetQuery.data.id,
        line_id: line.id,
        txn_date: date,
        description: description.slice(0, 240),
        merchant_key: merchantKey(description).slice(0, 80) || 'UNKNOWN',
        amount: signed,
        ignored: false,
        source: 'manual',
        created_by: userId,
      });
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: txnsKey(householdId) });
    },
    [budgetQuery.data, householdId, linesQuery.data, queryClient, userId],
  );

  const invalidateCarry = useCallback(async () => {
    if (!householdId) return;
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: carryKey(householdId) }),
      queryClient.invalidateQueries({ queryKey: carryEventsKey(householdId) }),
    ]);
  }, [householdId, queryClient]);

  const syncCarryAccruals = useCallback(
    async (asOfMonth?: string) => {
      if (!householdId || !supabase || !budgetQuery.data) throw new Error('Not ready');
      // Accruing before balances load treats every line as brand new and re-accrues old months.
      if (!carryQuery.isSuccess || !linesQuery.isSuccess || !txnsQuery.isSuccess) return 0;
      if (carryAccrueInFlight.current) return 0;
      carryAccrueInFlight.current = true;
      try {
      const lines = linesQuery.data ?? [];
      const txns = txnsQuery.data ?? [];
      const carries = carryQuery.data ?? [];
      const actions = carryAccrueActions({
        lines,
        txns,
        carries,
        asOfMonth: asOfMonth ?? monthStartIso(),
      });
      if (actions.length === 0) return 0;

      const byLine = new Map(carries.map((row) => [row.lineId, row]));
      const latestByLine = new Map<string, { balance: number; lastAccruedMonth: string }>();
      const blockedLines = new Set<string>();
      let applied = 0;

      for (const action of actions) {
        if (blockedLines.has(action.lineId)) continue;
        const { error: eventError } = await supabase.from('finance_budget_carry_events').insert({
          id: Crypto.randomUUID(),
          household_id: householdId,
          budget_id: budgetQuery.data.id,
          line_id: action.lineId,
          kind: 'accrue',
          amount: action.amount,
          source_month: action.monthStart,
          note: null,
          created_by: userId,
        });
        if (eventError && (eventError as { code?: string }).code === '23505') {
          // Month already accrued (another device/tab got there first) — our view is stale.
          blockedLines.add(action.lineId);
          continue;
        }
        throwIfError(eventError);
        applied += 1;
        latestByLine.set(action.lineId, {
          balance: action.nextBalance,
          lastAccruedMonth: action.monthStart,
        });
      }

      for (const [lineId, next] of latestByLine) {
        const existing = byLine.get(lineId);
        if (existing) {
          const { error } = await supabase
            .from('finance_budget_carry')
            .update({
              balance: next.balance,
              last_accrued_month: next.lastAccruedMonth,
            })
            .eq('id', existing.id);
          throwIfError(error);
        } else {
          const { error } = await supabase.from('finance_budget_carry').insert({
            id: Crypto.randomUUID(),
            household_id: householdId,
            budget_id: budgetQuery.data.id,
            line_id: lineId,
            balance: next.balance,
            last_accrued_month: next.lastAccruedMonth,
          });
          throwIfError(error);
        }
      }

      await invalidateCarry();
      return applied;
      } finally {
        carryAccrueInFlight.current = false;
      }
    },
    [
      budgetQuery.data,
      carryQuery.data,
      carryQuery.isSuccess,
      householdId,
      invalidateCarry,
      linesQuery.data,
      linesQuery.isSuccess,
      txnsQuery.data,
      txnsQuery.isSuccess,
      userId,
    ],
  );

  const clearCarryBalance = useCallback(
    async (lineId: string) => {
      if (!householdId || !supabase || !budgetQuery.data) throw new Error('Not ready');
      const existing = (carryQuery.data ?? []).find((row) => row.lineId === lineId);
      if (!existing || money2(existing.balance) === 0) return;
      const cleared = money2(existing.balance);
      const { error: eventError } = await supabase.from('finance_budget_carry_events').insert({
        id: Crypto.randomUUID(),
        household_id: householdId,
        budget_id: budgetQuery.data.id,
        line_id: lineId,
        kind: 'clear',
        amount: -cleared,
        note: 'Cleared',
        created_by: userId,
      });
      throwIfError(eventError);
      const { error } = await supabase
        .from('finance_budget_carry')
        .update({ balance: 0 })
        .eq('id', existing.id);
      throwIfError(error);
      await invalidateCarry();
    },
    [budgetQuery.data, carryQuery.data, householdId, invalidateCarry, userId],
  );

  const applyCarryToMonth = useCallback(
    async (lineId: string, monthStart: string, amountAbs?: number, targetLineId?: string) => {
      if (!householdId || !supabase || !budgetQuery.data) throw new Error('Not ready');
      const existing = (carryQuery.data ?? []).find((row) => row.lineId === lineId);
      if (!existing || money2(existing.balance) === 0) throw new Error('Nothing to apply');
      const applyAmount = clampApplyAmount(existing.balance, amountAbs ?? Math.abs(existing.balance));
      if (applyAmount === 0) throw new Error('Nothing to apply');
      const destLineId = targetLineId ?? lineId;
      const destLine = (linesQuery.data ?? []).find((line) => line.id === destLineId);
      if (!destLine || destLine.kind !== 'expense') throw new Error('Pick an expense category');

      // Event amount is the planned adjustment for target_month/target_line (+ under, − over).
      const { error: eventError } = await supabase.from('finance_budget_carry_events').insert({
        id: Crypto.randomUUID(),
        household_id: householdId,
        budget_id: budgetQuery.data.id,
        line_id: lineId,
        kind: 'apply',
        amount: applyAmount,
        target_line_id: destLineId,
        target_month: monthStart,
        note: destLineId === lineId ? `Applied to ${monthStart}` : `Applied to ${destLine.name}`,
        created_by: userId,
      });
      throwIfError(eventError);

      const nextBalance = money2(existing.balance - applyAmount);
      const { error } = await supabase
        .from('finance_budget_carry')
        .update({ balance: nextBalance })
        .eq('id', existing.id);
      throwIfError(error);
      await invalidateCarry();
    },
    [budgetQuery.data, carryQuery.data, householdId, invalidateCarry, linesQuery.data, userId],
  );

  const transferCarry = useCallback(
    async (fromLineId: string, toLineId: string, amountAbs?: number) => {
      if (!householdId || !supabase || !budgetQuery.data) throw new Error('Not ready');
      if (fromLineId === toLineId) throw new Error('Pick a different category');
      const from = (carryQuery.data ?? []).find((row) => row.lineId === fromLineId);
      if (!from || money2(from.balance) === 0) throw new Error('Nothing to move');
      const move = clampApplyAmount(from.balance, amountAbs ?? Math.abs(from.balance));
      if (move === 0) throw new Error('Nothing to move');
      const toLine = (linesQuery.data ?? []).find((line) => line.id === toLineId);
      if (!toLine || toLine.kind !== 'expense') throw new Error('Pick an expense category');

      const { error: outError } = await supabase.from('finance_budget_carry_events').insert({
        id: Crypto.randomUUID(),
        household_id: householdId,
        budget_id: budgetQuery.data.id,
        line_id: fromLineId,
        kind: 'transfer',
        amount: -move,
        target_line_id: toLineId,
        note: `Moved to ${toLine.name}`,
        created_by: userId,
      });
      throwIfError(outError);

      const { error: inError } = await supabase.from('finance_budget_carry_events').insert({
        id: Crypto.randomUUID(),
        household_id: householdId,
        budget_id: budgetQuery.data.id,
        line_id: toLineId,
        kind: 'transfer',
        amount: move,
        target_line_id: fromLineId,
        note: `Moved from category`,
        created_by: userId,
      });
      throwIfError(inError);

      const fromNext = money2(from.balance - move);
      const { error: fromUpdateError } = await supabase
        .from('finance_budget_carry')
        .update({ balance: fromNext })
        .eq('id', from.id);
      throwIfError(fromUpdateError);

      const toExisting = (carryQuery.data ?? []).find((row) => row.lineId === toLineId);
      if (toExisting) {
        const { error } = await supabase
          .from('finance_budget_carry')
          .update({ balance: money2(toExisting.balance + move) })
          .eq('id', toExisting.id);
        throwIfError(error);
      } else {
        const { error } = await supabase.from('finance_budget_carry').insert({
          id: Crypto.randomUUID(),
          household_id: householdId,
          budget_id: budgetQuery.data.id,
          line_id: toLineId,
          balance: move,
          last_accrued_month: from.lastAccruedMonth,
        });
        throwIfError(error);
      }
      await invalidateCarry();
    },
    [budgetQuery.data, carryQuery.data, householdId, invalidateCarry, linesQuery.data, userId],
  );

  const createImportedTxns = useCallback(
    async (
      rows: readonly {
        date: string;
        description: string;
        amount: number;
        merchantKey: string;
        lineId: string | null;
        ignored: boolean;
      }[],
    ) => {
      if (!householdId || !supabase || !budgetQuery.data) throw new Error('Not ready');
      if (rows.length === 0) return;
      const insertRows: Database['public']['Tables']['finance_budget_txns']['Insert'][] = rows.map((row) => ({
        id: Crypto.randomUUID(),
        household_id: householdId,
        budget_id: budgetQuery.data!.id,
        line_id: row.ignored ? null : row.lineId,
        txn_date: row.date.slice(0, 10),
        description: row.description.slice(0, 240),
        merchant_key: (row.merchantKey || merchantKey(row.description)).slice(0, 80) || 'UNKNOWN',
        amount: row.amount,
        ignored: Boolean(row.ignored),
        source: 'import',
        created_by: userId,
      }));
      await insertTxnRows(insertRows);
      await queryClient.invalidateQueries({ queryKey: txnsKey(householdId) });
    },
    [budgetQuery.data, householdId, queryClient, userId],
  );

  /** Upgrade a pending auth already in the budget with the posted bank description/date. */
  const replacePendingBudgetTxns = useCallback(
    async (
      rows: readonly {
        existingTxnId: string;
        date: string;
        description: string;
        merchantKey: string;
      }[],
    ) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      if (rows.length === 0) return;
      for (const row of rows) {
        const { error } = await supabase
          .from('finance_budget_txns')
          .update({
            txn_date: row.date.slice(0, 10),
            description: row.description.slice(0, 240),
            merchant_key: (row.merchantKey || merchantKey(row.description)).slice(0, 80) || 'UNKNOWN',
          })
          .eq('id', row.existingTxnId)
          .eq('household_id', householdId);
        throwIfError(error);
      }
      await queryClient.invalidateQueries({ queryKey: txnsKey(householdId) });
    },
    [householdId, queryClient],
  );

  const deleteTxn = useCallback(
    async (id: string) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const { error } = await supabase.from('finance_budget_txns').delete().eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: txnsKey(householdId) });
    },
    [householdId, queryClient],
  );

  const clearBudget = useCallback(
    async () => {
      if (!householdId || !supabase || !budgetQuery.data) throw new Error('Not ready');
      const budgetId = budgetQuery.data.id;
      const { error: txnError } = await supabase.from('finance_budget_txns').delete().eq('budget_id', budgetId);
      throwIfError(txnError);
      const { error: deleteError } = await supabase.from('finance_budget_lines').delete().eq('budget_id', budgetId);
      throwIfError(deleteError);
      const { error: setupError } = await supabase
        .from('finance_budgets')
        .update({ setup_completed_at: null })
        .eq('id', budgetId);
      throwIfError(setupError);
      await queryClient.invalidateQueries({ queryKey: budgetKey(householdId) });
      await queryClient.invalidateQueries({ queryKey: linesKey(householdId) });
      await queryClient.invalidateQueries({ queryKey: txnsKey(householdId) });
    },
    [budgetQuery.data, householdId, queryClient],
  );

  const applyStatementBudget = useCallback(
    async (input: { lines: ProposedBudgetLine[]; transactions: readonly ClassifiedStatementTxn[]; setPlanned: boolean }) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      if (input.lines.length === 0) throw new Error('Nothing to apply from that statement');
      const { data: budgetId, error: ensureError } = await supabase.rpc('ensure_finance_budget', {
        p_household_id: householdId,
      });
      throwIfError(ensureError);
      if (!budgetId) throw new Error('Could not open the household budget');
      const { data: existingRows, error: fetchError } = await supabase
        .from('finance_budget_lines')
        .select('*')
        .eq('budget_id', budgetId)
        .order('position');
      throwIfError(fetchError);
      const existing = (existingRows ?? []).map(lineFromRow);
      for (const proposed of input.lines) {
        const name = proposed.name.trim();
        if (!name) continue;
        const match = existing.find(
          (line) => line.kind === proposed.kind && line.name.trim().toLowerCase() === name.toLowerCase(),
        );
        if (match) {
          const patch: Database['public']['Tables']['finance_budget_lines']['Update'] = { spent: proposed.spent };
          if (input.setPlanned) patch.planned = proposed.spent;
          const { error } = await supabase.from('finance_budget_lines').update(patch).eq('id', match.id);
          throwIfError(error);
          continue;
        }
        const position = nextLinePosition(existing, proposed.kind);
        const id = Crypto.randomUUID();
        const { error } = await supabase.from('finance_budget_lines').insert({
          id,
          household_id: householdId,
          budget_id: budgetId,
          kind: proposed.kind,
          name,
          planned: input.setPlanned ? proposed.spent : 0,
          spent: proposed.spent,
          position,
          cadence: 'monthly',
          anchor_month: 1,
        });
        throwIfError(error);
        existing.push(
          asLine({
            id,
            householdId,
            budgetId,
            kind: proposed.kind,
            name,
            planned: input.setPlanned ? proposed.spent : 0,
            spent: proposed.spent,
            position,
          }),
        );
      }
      const { error: clearError } = await supabase.from('finance_budget_txns').delete().eq('budget_id', budgetId);
      throwIfError(clearError);
      const rows: Database['public']['Tables']['finance_budget_txns']['Insert'][] = [];
      for (const txn of input.transactions) {
        if (!txn.assignment) continue;
        const match =
          txn.assignment.ignore
            ? null
            : existing.find(
                (line) =>
                  line.kind === txn.assignment?.kind &&
                  line.name.trim().toLowerCase() === txn.assignment.name.trim().toLowerCase(),
              );
        rows.push({
          id: Crypto.randomUUID(),
          household_id: householdId,
          budget_id: budgetId,
          line_id: match?.id ?? null,
          txn_date: txn.date,
          description: txn.description.slice(0, 240),
          merchant_key: txn.merchantKey.slice(0, 80) || 'UNKNOWN',
          amount: txn.amount,
          ignored: Boolean(txn.assignment.ignore),
          source: 'import',
        });
      }
      await insertTxnRows(rows);
      await markBudgetSet(budgetId);
      await queryClient.invalidateQueries({ queryKey: budgetKey(householdId) });
      await queryClient.invalidateQueries({ queryKey: linesKey(householdId) });
      await queryClient.invalidateQueries({ queryKey: txnsKey(householdId) });
    },
    [householdId, markBudgetSet, queryClient],
  );

  const reclassifyTxns = useCallback(
    async (input: { assignment: StatementAssignment; txnIds: readonly string[] }) => {
      if (!householdId || !supabase || !budgetQuery.data) throw new Error('Not ready');
      if (input.txnIds.length === 0) throw new Error('Pick a transaction');
      const lines = [...(linesQuery.data ?? [])];
      let lineId: string | null = null;
      let ignored = false;
      if (input.assignment.ignore) {
        ignored = true;
      } else {
        const name = input.assignment.name.trim();
        if (!name) throw new Error('Give this a category');
        let match = lines.find(
          (line) => line.kind === input.assignment.kind && line.name.trim().toLowerCase() === name.toLowerCase(),
        );
        if (!match) {
          const id = Crypto.randomUUID();
          const position = nextLinePosition(lines, input.assignment.kind);
          const { error } = await supabase.from('finance_budget_lines').insert({
            id,
            household_id: householdId,
            budget_id: budgetQuery.data.id,
            kind: input.assignment.kind,
            name,
            planned: 0,
            spent: 0,
            position,
            cadence: 'monthly',
            anchor_month: 1,
          });
          throwIfError(error);
          match = asLine({
            id,
            householdId,
            budgetId: budgetQuery.data.id,
            kind: input.assignment.kind,
            name,
            position,
          });
          lines.push(match);
        }
        lineId = match.id;
      }
      for (let i = 0; i < input.txnIds.length; i += TXN_CHUNK) {
        const { error } = await supabase
          .from('finance_budget_txns')
          .update({ line_id: lineId, ignored })
          .in('id', input.txnIds.slice(i, i + TXN_CHUNK) as string[]);
        throwIfError(error);
      }
      await queryClient.invalidateQueries({ queryKey: linesKey(householdId) });
      await queryClient.invalidateQueries({ queryKey: txnsKey(householdId) });
    },
    [budgetQuery.data, householdId, linesQuery.data, queryClient],
  );

  const createPortfolio = useCallback(
    async (draft: PortfolioDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const name = draft.name.trim();
      if (!name) throw new Error('Give this portfolio a name');
      const holderId = formatHolderId(draft.holderId);
      const { error } = await supabase.from('finance_share_portfolios').insert({
        id: Crypto.randomUUID(),
        household_id: householdId,
        created_by: userId,
        name,
        broker: draft.broker?.trim() || null,
        holder_kind: holderIdKind(holderId),
        holder_id: holderId,
        postcode: draft.postcode?.trim() || null,
        notes: draft.notes?.trim() || null,
      });
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: portfoliosKey(householdId) });
    },
    [householdId, queryClient, userId],
  );

  const updatePortfolio = useCallback(
    async (id: string, draft: PortfolioDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const name = draft.name.trim();
      if (!name) throw new Error('Give this portfolio a name');
      const holderId = formatHolderId(draft.holderId);
      const { error } = await supabase
        .from('finance_share_portfolios')
        .update({
          name,
          broker: draft.broker?.trim() || null,
          holder_kind: holderIdKind(holderId),
          holder_id: holderId,
          postcode: draft.postcode?.trim() || null,
          notes: draft.notes?.trim() || null,
        })
        .eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: portfoliosKey(householdId) });
    },
    [householdId, queryClient],
  );

  const deletePortfolio = useCallback(
    async (id: string) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const { error } = await supabase.from('finance_share_portfolios').delete().eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: portfoliosKey(householdId) });
      await queryClient.invalidateQueries({ queryKey: holdingsKey(householdId) });
    },
    [householdId, queryClient],
  );

  const createHolding = useCallback(
    async (portfolioId: string, draft: HoldingDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const symbol = normalizeAsxSymbol(draft.symbol);
      if (!isAsxSymbol(symbol)) throw new Error('Use an ASX code such as CBA or VAS');
      const units = parseMoney(draft.units) ?? 0;
      const { error } = await supabase.from('finance_share_holdings').insert({
        id: Crypto.randomUUID(),
        household_id: householdId,
        portfolio_id: portfolioId,
        symbol,
        name: draft.name?.trim() || null,
        units,
        cost_per_unit: parseMoney(draft.costPerUnit),
      });
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: holdingsKey(householdId) });
    },
    [householdId, queryClient],
  );

  const updateHolding = useCallback(
    async (id: string, draft: HoldingDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const symbol = normalizeAsxSymbol(draft.symbol);
      if (!isAsxSymbol(symbol)) throw new Error('Use an ASX code such as CBA or VAS');
      const { error } = await supabase
        .from('finance_share_holdings')
        .update({
          symbol,
          name: draft.name?.trim() || null,
          units: parseMoney(draft.units) ?? 0,
          cost_per_unit: parseMoney(draft.costPerUnit),
        })
        .eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: holdingsKey(householdId) });
    },
    [householdId, queryClient],
  );

  const deleteHolding = useCallback(
    async (id: string) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const { error } = await supabase.from('finance_share_holdings').delete().eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: holdingsKey(householdId) });
    },
    [householdId, queryClient],
  );

  const refreshQuotes = useCallback(
    async (symbols?: string[]) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const holdings = holdingsQuery.data ?? [];
      const wanted = [...new Set((symbols ?? holdings.map((item) => item.symbol)).map(normalizeAsxSymbol).filter(Boolean))];
      if (wanted.length === 0) return { updated: 0, missing: [] as string[] };
      const { quotes, missing } = await fetchShareQuotes(wanted);
      const pricedAt = new Date().toISOString();
      for (const quote of quotes) {
        const { error } = await supabase
          .from('finance_share_holdings')
          .update({
            last_price: quote.price,
            priced_at: pricedAt,
            ...(quote.name ? { name: quote.name } : {}),
          })
          .eq('household_id', householdId)
          .eq('symbol', quote.symbol);
        throwIfError(error);
      }
      await queryClient.invalidateQueries({ queryKey: holdingsKey(householdId) });
      return { updated: quotes.length, missing };
    },
    [holdingsQuery.data, householdId, queryClient],
  );

  const createCryptoHolding = useCallback(
    async (draft: CryptoHoldingDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const symbol = normalizeCryptoSymbol(draft.symbol);
      if (!isCryptoSymbol(symbol)) throw new Error('Use a crypto code like BTC or ETH');
      const units = parseMoney(draft.units) ?? 0;
      if (units < 0) throw new Error('Units cannot be negative');
      const { error } = await supabase.from('finance_crypto_holdings').insert({
        id: Crypto.randomUUID(),
        household_id: householdId,
        created_by: userId,
        symbol,
        name: draft.name?.trim() || null,
        units,
        cost_per_unit: parseMoney(draft.costPerUnit),
      });
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: cryptoHoldingsKey(householdId) });
    },
    [householdId, queryClient, userId],
  );

  const updateCryptoHolding = useCallback(
    async (id: string, draft: CryptoHoldingDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const symbol = normalizeCryptoSymbol(draft.symbol);
      if (!isCryptoSymbol(symbol)) throw new Error('Use a crypto code like BTC or ETH');
      const units = parseMoney(draft.units) ?? 0;
      if (units < 0) throw new Error('Units cannot be negative');
      const { error } = await supabase
        .from('finance_crypto_holdings')
        .update({
          symbol,
          name: draft.name?.trim() || null,
          units,
          cost_per_unit: parseMoney(draft.costPerUnit),
        })
        .eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: cryptoHoldingsKey(householdId) });
    },
    [householdId, queryClient],
  );

  const deleteCryptoHolding = useCallback(
    async (id: string) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const { error } = await supabase.from('finance_crypto_holdings').delete().eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: cryptoHoldingsKey(householdId) });
    },
    [householdId, queryClient],
  );

  const refreshCryptoQuotes = useCallback(
    async (symbols?: string[]) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const holdings = cryptoHoldingsQuery.data ?? [];
      const wanted = [
        ...new Set((symbols ?? holdings.map((item) => item.symbol)).map(normalizeCryptoSymbol).filter(Boolean)),
      ];
      if (wanted.length === 0) return { updated: 0, missing: [] as string[] };
      const { quotes, missing } = await fetchCryptoQuotes(wanted, currency);
      const pricedAt = new Date().toISOString();
      for (const quote of quotes) {
        const { error } = await supabase
          .from('finance_crypto_holdings')
          .update({
            last_price: quote.price,
            priced_at: pricedAt,
            ...(quote.name ? { name: quote.name } : {}),
          })
          .eq('household_id', householdId)
          .eq('symbol', quote.symbol);
        throwIfError(error);
      }
      await queryClient.invalidateQueries({ queryKey: cryptoHoldingsKey(householdId) });
      return { updated: quotes.length, missing };
    },
    [cryptoHoldingsQuery.data, currency, householdId, queryClient],
  );

  const createMetalHolding = useCallback(
    async (draft: MetalHoldingDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      if (!isMetalKind(draft.metal)) throw new Error('Choose gold, silver, platinum, or palladium');
      if (!isMetalUnit(draft.unit)) throw new Error('Choose troy ounces, grams, or kilograms');
      const weight = parseMetalWeight(draft.weight);
      if (weight == null || weight <= 0) throw new Error('Enter a weight greater than zero');
      const quantity = parseMetalQuantity(draft.quantity);
      if (quantity == null) throw new Error('Enter how many you have, at least 1');
      const premiumPercent = parseMetalPremium(draft.premiumPercent);
      if (premiumPercent == null) throw new Error('Premium cannot be below -100%');
      const { error } = await supabase.from('finance_metal_holdings').insert({
        id: Crypto.randomUUID(),
        household_id: householdId,
        created_by: userId,
        metal: draft.metal,
        name: draft.name?.trim() || null,
        weight,
        unit: draft.unit,
        quantity,
        cost_per_unit: parseMoney(draft.costPerUnit),
        premium_percent: premiumPercent,
      });
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: metalHoldingsKey(householdId) });
    },
    [householdId, queryClient, userId],
  );

  const updateMetalHolding = useCallback(
    async (id: string, draft: MetalHoldingDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      if (!isMetalKind(draft.metal)) throw new Error('Choose gold, silver, platinum, or palladium');
      if (!isMetalUnit(draft.unit)) throw new Error('Choose troy ounces, grams, or kilograms');
      const weight = parseMetalWeight(draft.weight);
      if (weight == null || weight <= 0) throw new Error('Enter a weight greater than zero');
      const quantity = parseMetalQuantity(draft.quantity);
      if (quantity == null) throw new Error('Enter how many you have, at least 1');
      const premiumPercent = parseMetalPremium(draft.premiumPercent);
      if (premiumPercent == null) throw new Error('Premium cannot be below -100%');
      const { error } = await supabase
        .from('finance_metal_holdings')
        .update({
          metal: draft.metal,
          name: draft.name?.trim() || null,
          weight,
          unit: draft.unit,
          quantity,
          cost_per_unit: parseMoney(draft.costPerUnit),
          premium_percent: premiumPercent,
        })
        .eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: metalHoldingsKey(householdId) });
    },
    [householdId, queryClient],
  );

  const deleteMetalHolding = useCallback(
    async (id: string) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const { error } = await supabase.from('finance_metal_holdings').delete().eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: metalHoldingsKey(householdId) });
    },
    [householdId, queryClient],
  );

  const refreshMetalQuotes = useCallback(
    async (metals?: MetalKind[]) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const holdings = metalHoldingsQuery.data ?? [];
      const wanted = [...new Set((metals ?? holdings.map((item) => item.metal)).filter(isMetalKind))];
      if (wanted.length === 0) return { updated: 0, missing: [] as string[] };
      const { quotes, missing } = await fetchMetalQuotes(wanted, currency);
      const pricedAt = new Date().toISOString();
      for (const quote of quotes) {
        const { error } = await supabase
          .from('finance_metal_holdings')
          .update({
            last_price: quote.price,
            priced_at: pricedAt,
          })
          .eq('household_id', householdId)
          .eq('metal', quote.metal);
        throwIfError(error);
      }
      await queryClient.invalidateQueries({ queryKey: metalHoldingsKey(householdId) });
      return { updated: quotes.length, missing };
    },
    [currency, householdId, metalHoldingsQuery.data, queryClient],
  );

  const importHoldings = useCallback(
    async (portfolioId: string | null, parsed: ShareImportResult) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      if (parsed.holdings.length === 0) throw new Error('No holdings found in that file');
      let targetId = portfolioId;
      let portfolio = targetId ? (portfoliosQuery.data ?? []).find((item) => item.id === targetId) ?? null : null;
      if (!targetId || !portfolio) {
        targetId = Crypto.randomUUID();
        const holderId = parsed.holderId;
        const name = parsed.format === 'chess' ? 'CHESS' : 'ASX';
        const { error: createError } = await supabase.from('finance_share_portfolios').insert({
          id: targetId,
          household_id: householdId,
          created_by: userId,
          name,
          holder_kind: parsed.holderKind,
          holder_id: holderId,
        });
        throwIfError(createError);
      }
      if (!targetId) throw new Error('Choose a portfolio first');
      const pricedAt = new Date().toISOString();
      const rows: Database['public']['Tables']['finance_share_holdings']['Insert'][] = parsed.holdings.map((holding) => {
        const row: Database['public']['Tables']['finance_share_holdings']['Insert'] = {
          household_id: householdId,
          portfolio_id: targetId,
          symbol: holding.symbol,
          units: holding.units,
        };
        if (holding.name) row.name = holding.name;
        if (holding.costPerUnit != null) row.cost_per_unit = holding.costPerUnit;
        if (holding.lastPrice != null) {
          row.last_price = holding.lastPrice;
          row.priced_at = pricedAt;
        }
        return row;
      });
      const { error } = await supabase.from('finance_share_holdings').upsert(rows, {
        onConflict: 'portfolio_id,symbol',
        defaultToNull: false,
      });
      throwIfError(error);
      if (parsed.holderId && portfolio && !portfolio.holderId) {
        const { error: holderError } = await supabase
          .from('finance_share_portfolios')
          .update({
            holder_id: parsed.holderId,
            holder_kind: parsed.holderKind,
          })
          .eq('id', targetId);
        throwIfError(holderError);
      }
      await queryClient.invalidateQueries({ queryKey: portfoliosKey(householdId) });
      await queryClient.invalidateQueries({ queryKey: holdingsKey(householdId) });
      try {
        await refreshQuotes(parsed.holdings.map((holding) => holding.symbol));
      } catch {
        // Import is saved even if the quote feed is down.
      }
      return targetId;
    },
    [householdId, portfoliosQuery.data, queryClient, refreshQuotes, userId],
  );

  const createCollectible = useCallback(
    async (draft: CollectibleDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const name = draft.name.trim();
      if (!name) throw new Error('Give this collectible a name');
      const quantity = Math.max(1, Math.floor(parseMoney(draft.quantity) ?? 1));
      const { error } = await supabase.from('finance_collectibles').insert({
        id: Crypto.randomUUID(),
        household_id: householdId,
        created_by: userId,
        name,
        kind: draft.kind,
        condition: draft.condition,
        quantity,
        catalog_id: draft.catalogId?.trim() || null,
        source: draft.source ?? 'manual',
        source_url: draft.sourceUrl?.trim() || null,
        image_url: draft.imageUrl?.trim() || null,
        purchased_value: parseMoney(draft.purchasedValue),
        market_value: parseMoney(draft.marketValue) ?? 0,
        notes: draft.notes?.trim() || null,
        valued_at: draft.valuedAt ?? (draft.catalogId?.trim() ? new Date().toISOString() : null),
      });
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: collectiblesKey(householdId) });
    },
    [householdId, queryClient, userId],
  );

  const updateCollectible = useCallback(
    async (id: string, draft: CollectibleDraft) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const name = draft.name.trim();
      if (!name) throw new Error('Give this collectible a name');
      const patch: Database['public']['Tables']['finance_collectibles']['Update'] = {
        name,
        kind: draft.kind,
        condition: draft.condition,
        quantity: Math.max(1, Math.floor(parseMoney(draft.quantity) ?? 1)),
        catalog_id: draft.catalogId?.trim() || null,
        source: draft.source ?? 'manual',
        source_url: draft.sourceUrl?.trim() || null,
        image_url: draft.imageUrl?.trim() || null,
        purchased_value: parseMoney(draft.purchasedValue),
        market_value: parseMoney(draft.marketValue) ?? 0,
        notes: draft.notes?.trim() || null,
        valued_at: draft.valuedAt === undefined ? undefined : draft.valuedAt,
      };
      const { error } = await supabase.from('finance_collectibles').update(patch).eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: collectiblesKey(householdId) });
    },
    [householdId, queryClient],
  );

  const deleteCollectible = useCallback(
    async (id: string) => {
      if (!householdId || !supabase) throw new Error('Not ready');
      const { error } = await supabase.from('finance_collectibles').delete().eq('id', id);
      throwIfError(error);
      await queryClient.invalidateQueries({ queryKey: collectiblesKey(householdId) });
    },
    [householdId, queryClient],
  );

  const applyAutoDebits = useCallback(
    async (monthStart: string = monthStartIso()) => {
      if (!householdId || !supabase || !budgetQuery.data) return;
      if (!canManageFinances(role)) return;
      const lines = linesQuery.data ?? [];
      const txns = txnsQuery.data ?? [];
      const drafts = missingAutoApplyTxns(lines, txns, monthStart, new Date(), { bankFeedActive });
      if (drafts.length === 0) return;
      for (const draft of drafts) {
        const line = lines.find((item) => item.id === draft.lineId);
        if (!line) continue;
        const signed = line.kind === 'income' ? draft.amount : -draft.amount;
        const { error } = await supabase.from('finance_budget_txns').insert({
          id: Crypto.randomUUID(),
          household_id: householdId,
          budget_id: budgetQuery.data.id,
          line_id: line.id,
          txn_date: draft.date,
          description: draft.description,
          merchant_key: draft.merchantKey,
          amount: signed,
          ignored: false,
          source: 'auto',
        });
        if (error && error.code === '23505') continue;
        throwIfError(error);
        const { error: stampError } = await supabase
          .from('finance_budget_lines')
          .update({ auto_applied_month: monthStart })
          .eq('id', line.id);
        throwIfError(stampError);
      }
      await queryClient.invalidateQueries({ queryKey: linesKey(householdId) });
      await queryClient.invalidateQueries({ queryKey: txnsKey(householdId) });
    },
    [bankFeedActive, budgetQuery.data, householdId, linesQuery.data, queryClient, role, txnsQuery.data],
  );

  const applySurplusCapture = useCallback(
    async () => {
      if (!householdId || !supabase || !budgetQuery.data) return;
      if (!canManageFinances(role)) return;
      let lines = [...(linesQuery.data ?? [])];
      const txns = txnsQuery.data ?? [];
      if (!isBudgetSet(lines, txns, budgetQuery.data.setupCompletedAt)) return;
      let changed = false;

      // Ensure Leftover capture line (rename legacy Savings & Investments / Buffer).
      const leftoverAction = ensureLeftoverCaptureAction(lines);
      if (leftoverAction?.action === 'rename') {
        const { error } = await supabase
          .from('finance_budget_lines')
          .update({ name: leftoverAction.name, capture_surplus: true, auto_apply: false, parent_id: null })
          .eq('id', leftoverAction.lineId);
        throwIfError(error);
        lines = lines.map((line) =>
          line.id === leftoverAction.lineId
            ? { ...line, name: leftoverAction.name, captureSurplus: true, autoApply: false, parentId: null }
            : line,
        );
        changed = true;
      } else if (leftoverAction?.action === 'insert') {
        const id = Crypto.randomUUID();
        const position = nextLinePosition(lines, 'expense');
        const { error } = await supabase.from('finance_budget_lines').insert({
          id,
          household_id: householdId,
          budget_id: budgetQuery.data.id,
          kind: 'expense',
          name: SURPLUS_CAPTURE_NAME,
          planned: 0,
          spent: 0,
          position,
          cadence: 'monthly',
          anchor_month: 1,
          parent_id: null,
          auto_apply: false,
          capture_surplus: true,
        });
        throwIfError(error);
        lines = [
          ...lines,
          asLine({
            id,
            householdId,
            budgetId: budgetQuery.data.id,
            kind: 'expense',
            name: SURPLUS_CAPTURE_NAME,
            position,
            captureSurplus: true,
          }),
        ];
        changed = true;
      }

      // Ensure Sundry income exists for gifts / one-offs.
      const sundryAction = ensureSundryIncomeAction(lines);
      if (sundryAction?.action === 'rename') {
        const { error } = await supabase
          .from('finance_budget_lines')
          .update({ name: sundryAction.name })
          .eq('id', sundryAction.lineId);
        throwIfError(error);
        lines = lines.map((line) => (line.id === sundryAction.lineId ? { ...line, name: sundryAction.name } : line));
        changed = true;
      } else if (sundryAction?.action === 'insert') {
        const id = Crypto.randomUUID();
        const position = nextLinePosition(lines, 'income');
        const { error } = await supabase.from('finance_budget_lines').insert({
          id,
          household_id: householdId,
          budget_id: budgetQuery.data.id,
          kind: 'income',
          name: SUNDRY_INCOME_NAME,
          planned: 0,
          spent: 0,
          position,
          cadence: 'monthly',
          anchor_month: 1,
          parent_id: null,
          auto_apply: false,
          capture_surplus: false,
        });
        throwIfError(error);
        lines = [
          ...lines,
          asLine({
            id,
            householdId,
            budgetId: budgetQuery.data.id,
            kind: 'income',
            name: SUNDRY_INCOME_NAME,
            position,
          }),
        ];
        changed = true;
      }

      // Delete legacy fake “Surplus allocated” balancing rows.
      const actions = surplusAllocateActions(lines, txns);
      for (const action of actions) {
        if (action.action === 'delete' && action.txnId) {
          const { error } = await supabase.from('finance_budget_txns').delete().eq('id', action.txnId);
          throwIfError(error);
          changed = true;
        }
      }

      if (!changed) return;
      await queryClient.invalidateQueries({ queryKey: linesKey(householdId) });
      await queryClient.invalidateQueries({ queryKey: txnsKey(householdId) });
    },
    [budgetQuery.data, householdId, linesQuery.data, queryClient, role, txnsQuery.data],
  );

  useEffect(() => {
    if (!ready || !canManageFinances(role) || autoApplyBusy.current) return;
    if (!linesQuery.data || !txnsQuery.data || !budgetQuery.data) return;
    const lines = linesQuery.data;
    const txns = txnsQuery.data;
    if (!isBudgetSet(lines, txns, budgetQuery.data.setupCompletedAt)) return;
    const needsDebit = missingAutoApplyTxns(lines, txns, monthStartIso(), new Date(), { bankFeedActive }).length > 0;
    const needsSurplus =
      Boolean(ensureSundryIncomeAction(lines)) ||
      Boolean(ensureLeftoverCaptureAction(lines)) ||
      surplusAllocateActions(lines, txns).length > 0;
    if (!needsDebit && !needsSurplus) return;
    autoApplyBusy.current = true;
    void (async () => {
      await applyAutoDebits();
      await applySurplusCapture();
    })()
      .catch(() => undefined)
      .finally(() => {
        autoApplyBusy.current = false;
      });
  }, [applyAutoDebits, applySurplusCapture, bankFeedActive, budgetQuery.data, linesQuery.data, ready, role, txnsQuery.data]);

  return {
    currency,
    online,
    accounts: accountsQuery.data ?? [],
    budget: budgetQuery.data ?? null,
    lines: linesQuery.data ?? [],
    txns: txnsQuery.data ?? [],
    carries: carryQuery.data ?? [],
    carryEvents: carryEventsQuery.data ?? [],
    appliedCarryForMonth: (monthStart: string) => appliedCarryByLine(carryEventsQuery.data ?? [], monthStart),
    portfolios: portfoliosQuery.data ?? [],
    holdings: holdingsQuery.data ?? [],
    cryptoHoldings: cryptoHoldingsQuery.data ?? [],
    metalHoldings: metalHoldingsQuery.data ?? [],
    collectibles: collectiblesQuery.data ?? [],
    loading:
      accountsQuery.isLoading ||
      budgetQuery.isLoading ||
      (Boolean(budgetQuery.data) && linesQuery.isLoading) ||
      (Boolean(budgetQuery.data) && txnsQuery.isLoading) ||
      (Boolean(budgetQuery.data) && carryQuery.isLoading) ||
      portfoliosQuery.isLoading ||
      holdingsQuery.isLoading ||
      cryptoHoldingsQuery.isLoading ||
      metalHoldingsQuery.isLoading ||
      collectiblesQuery.isLoading,
    error:
      accountsQuery.error ??
      budgetQuery.error ??
      linesQuery.error ??
      txnsQuery.error ??
      carryQuery.error ??
      carryEventsQuery.error ??
      portfoliosQuery.error ??
      holdingsQuery.error ??
      cryptoHoldingsQuery.error ??
      metalHoldingsQuery.error ??
      collectiblesQuery.error,
    createAccount,
    updateAccount,
    deleteAccount,
    createLine,
    updateLine,
    deleteLine,
    moveLine,
    saveBudgetPlan,
    saveSetupProgress,
    completeGuidedSetup,
    saveLineEdits,
    saveMerchantRules,
    bankFeedActive,
    createTxn,
    createImportedTxns,
    replacePendingBudgetTxns,
    deleteTxn,
    clearBudget,
    syncCarryAccruals,
    clearCarryBalance,
    applyCarryToMonth,
    transferCarry,
    applyAutoDebits,
    applyStatementBudget,
    reclassifyTxns,
    createPortfolio,
    updatePortfolio,
    deletePortfolio,
    createHolding,
    updateHolding,
    deleteHolding,
    importHoldings,
    refreshQuotes,
    createCryptoHolding,
    updateCryptoHolding,
    deleteCryptoHolding,
    refreshCryptoQuotes,
    createMetalHolding,
    updateMetalHolding,
    deleteMetalHolding,
    refreshMetalQuotes,
    createCollectible,
    updateCollectible,
    deleteCollectible,
  };
}
