import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import {
  budgetLineGroups,
  budgetTotals,
  budgetTxnDisplayAmount,
  canEditBudgetTxn,
  canEnterBudgetAmounts,
  canManageBudgetPlan,
  appliedCarryByLine,
  carryDashboardRows,
  cadenceDueLabel,
  cadenceDueMonths,
  cadenceLabel,
  defaultTxnDateForMonth,
  deferredPeriodicalLines,
  formatCarryBalance,
  formatMoney,
  isBudgetSet,
  linePathName,
  lineProgress,
  linesForMonth,
  MONTH_SHORT_NAMES,
  monthLabel,
  monthStartIso,
  monthSummaries,
  rollupLine,
  shiftMonth,
  spendStatus,
  surplusCaptureLine,
  txnsForBudgetLine,
  txnsInMonth,
  visibleLinesForMonth,
  variableBillExpected,
  type BudgetLineGroup,
  type FinanceBudgetLine,
  type FinanceBudgetLineKind,
  type FinanceBudgetTxn,
  type SpendStatus,
} from '@kinexus/domain';

import { Btn, ErrorText } from '@/src/features/household/ui';
import { FilterBar, FilterDropdown, useFilterMenus } from '@/src/features/shell/FilterMenu';
import { FinancesChrome, MoneyBar } from '@/src/features/finances/FinancesShared';
import { BudgetEntrySheet, BudgetLineSheet } from '@/src/features/finances/sheets';
import { AddTransactionsSheet } from '@/src/features/finances/budget/AddTransactionsSheet';
import { CarryDashboardSheet } from '@/src/features/finances/budget/CarryDashboardSheet';
import { BankFeedSheet } from '@/src/features/finances/budget/BankFeedSheet';
import { useBankFeed } from '@/src/features/finances/budget/use-bank-feed';
import {
  clearStashedBudgetTxnShare,
  peekStashedBudgetTxnShare,
  takeStashedBudgetTxnShare,
  type StashedBudgetTxnShare,
} from '@/src/features/finances/budget/budget-txn-share-stash';
import { BudgetEditScreen } from '@/src/features/finances/budget/edit/BudgetEditScreen';
import { setupStateFromLines } from '@/src/features/finances/budget/edit/edit-model';
import { BudgetSetupWizard } from '@/src/features/finances/budget/setup/BudgetSetupWizard';
import type { SetupState } from '@/src/features/finances/budget/setup/setup-model';
import { Toast } from '@/src/features/meals/Toast';
import { actionErrorMessage, useFinancesSync, type BudgetLineDraft } from '@/src/features/finances/use-finances-sync';
import { EmptyState, LoadingState } from '@/src/features/shell/states';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useAuth } from '@/src/lib/auth';
import { confirmAction } from '@/src/lib/confirm';
import { useHousehold } from '@/src/lib/household';

const SPREAD_KEY = 'kinexus.budget.spreadPeriodical';

function readSpreadPeriodical(): boolean {
  try {
    return globalThis.localStorage?.getItem(SPREAD_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSpreadPeriodical(value: boolean) {
  try {
    globalThis.localStorage?.setItem(SPREAD_KEY, value ? '1' : '0');
  } catch {
    /* ignore */
  }
}

function bankFeedErrorMessage(reason: string | undefined): string {
  switch (reason) {
    case 'declined':
      return 'Bank sharing wasn’t completed. Try again and pick the accounts to share.';
    case 'expired':
    case 'invalid_state':
      return 'That bank connection link expired. Start again from Connect my bank.';
    case 'not_configured':
      return 'Bank feeds aren’t set up on this server yet.';
    case 'credit_exhausted':
      return 'Bank feeds are paused right now. Try again later.';
    default:
      return `Couldn’t connect your bank${reason ? ` (${reason})` : ''}. Please try again.`;
  }
}

export function BudgetScreen() {
  const { mode } = useExperienceMode();
  const { user } = useAuth();
  const { role } = useHousehold();
  const router = useRouter();
  const params = useLocalSearchParams<{
    addTransactions?: string | string[];
    bankFeed?: string | string[];
    reason?: string | string[];
  }>();
  const finances = useFinancesSync();
  const bankFeed = useBankFeed();
  const [bankFeedOpen, setBankFeedOpen] = useState(false);
  const [feedIntake, setFeedIntake] = useState<typeof bankFeed.inbox | null>(null);
  const canPlan = canManageBudgetPlan(role);
  const canEnter = canEnterBudgetAmounts(role);
  const canManage = canPlan;
  const desktop = mode === 'desktop';
  const [setupOpen, setSetupOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardSeed, setWizardSeed] = useState<SetupState | null>(null);
  const [bankReturn, setBankReturn] = useState(false);
  const [lineOpen, setLineOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceBudgetLine | null>(null);
  const [entryOpen, setEntryOpen] = useState(false);
  const [carryOpen, setCarryOpen] = useState(false);
  const [addTxnsOpen, setAddTxnsOpen] = useState(false);
  const [sharedIntake, setSharedIntake] = useState<StashedBudgetTxnShare | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [addingTo, setAddingTo] = useState<FinanceBudgetLine | null>(null);
  const [defaultKind, setDefaultKind] = useState<FinanceBudgetLineKind>('expense');
  const [parentForNew, setParentForNew] = useState<FinanceBudgetLine | null>(null);
  const [monthStart, setMonthStart] = useState(() => monthStartIso());
  const [spreadPeriodical, setSpreadPeriodical] = useState(readSpreadPeriodical);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const monthView = useMemo(() => ({ spreadPeriodical }), [spreadPeriodical]);

  useEffect(() => {
    const flag = Array.isArray(params.addTransactions) ? params.addTransactions[0] : params.addTransactions;
    const stashed = peekStashedBudgetTxnShare();
    if (flag !== '1' && !stashed) return;
    const intake = takeStashedBudgetTxnShare();
    if (!intake) return;
    setSharedIntake(intake);
    setAddTxnsOpen(true);
    setActionError(null);
    if (flag === '1') {
      router.replace('/finances');
    }
  }, [params.addTransactions, router]);

  // Return from the OpenFeed connect flow (/finances?bankFeed=connected|error&reason=…).
  useEffect(() => {
    const flag = Array.isArray(params.bankFeed) ? params.bankFeed[0] : params.bankFeed;
    if (!flag) return;
    const reason = Array.isArray(params.reason) ? params.reason[0] : params.reason;
    if (flag === 'connected') {
      setToast('Bank connected — transactions will appear shortly');
    } else {
      setActionError(bankFeedErrorMessage(reason));
    }
    setBankReturn(true);
    router.replace('/finances');
  }, [params.bankFeed, params.reason, router]);

  // Back from the bank: mid-setup goes straight back into the wizard, otherwise the bank feed sheet.
  useEffect(() => {
    if (!bankReturn || !finances.budget) return;
    setBankReturn(false);
    if (finances.budget.setupStep && !finances.budget.setupCompletedAt) setWizardOpen(true);
    else setBankFeedOpen(true);
  }, [bankReturn, finances.budget]);

  const budgetReady = isBudgetSet(finances.lines, finances.txns, finances.budget?.setupCompletedAt);
  const appliedCarry = useMemo(
    () => appliedCarryByLine(finances.carryEvents, monthStart),
    [finances.carryEvents, monthStart],
  );
  const monthLines = useMemo(
    () => linesForMonth(finances.lines, finances.txns, monthStart, monthView, appliedCarry),
    [appliedCarry, finances.lines, finances.txns, monthStart, monthView],
  );
  const carryRows = useMemo(
    () => carryDashboardRows(finances.lines, finances.carries),
    [finances.carries, finances.lines],
  );
  const carryByLine = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of finances.carries) map.set(row.lineId, row.balance);
    return map;
  }, [finances.carries]);

  useEffect(() => {
    if (!budgetReady || !canEnter || !finances.online) return;
    void finances.syncCarryAccruals(monthStart).catch(() => undefined);
    // Accrue when month/data settles; sync function is stable enough per load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budgetReady, canEnter, finances.online, finances.lines.length, finances.txns.length, monthStart]);
  const monthTxns = useMemo(() => txnsInMonth(finances.txns, monthStart), [finances.txns, monthStart]);
  const totals = useMemo(() => budgetTotals(monthLines), [monthLines]);
  const monthStatus = useMemo(
    () => spendStatus(totals.expensePlanned, totals.expenseSpent),
    [totals.expensePlanned, totals.expenseSpent],
  );
  const visibleLines = useMemo(
    () => visibleLinesForMonth(monthLines, monthStart, monthView),
    [monthLines, monthStart, monthView],
  );
  const income = useMemo(
    () => budgetLineGroups(visibleLines.filter((line) => line.kind === 'income')),
    [visibleLines],
  );
  const expenses = useMemo(
    () => budgetLineGroups(visibleLines.filter((line) => line.kind === 'expense')),
    [visibleLines],
  );
  const periodical = useMemo(
    () => deferredPeriodicalLines(finances.lines, monthLines, monthStart, monthView),
    [finances.lines, monthLines, monthStart, monthView],
  );
  const surplusSink = useMemo(() => surplusCaptureLine(visibleLines) ?? surplusCaptureLine(finances.lines), [finances.lines, visibleLines]);
  const history = useMemo(() => {
    const items = monthSummaries(finances.lines, finances.txns);
    if (items.some((item) => item.monthStart === monthStart)) return items;
    return [...items, {
      monthStart,
      label: monthLabel(monthStart),
      incomePlanned: totals.incomePlanned,
      incomeSpent: totals.incomeSpent,
      expensePlanned: totals.expensePlanned,
      expenseSpent: totals.expenseSpent,
      leftoverPlanned: totals.leftoverPlanned,
      leftoverActual: totals.leftoverActual,
      over: monthStatus.over,
      overBy: monthStatus.overBy,
      left: monthStatus.left,
    }].sort((a, b) => a.monthStart.localeCompare(b.monthStart));
  }, [finances.lines, finances.txns, monthStart, monthStatus, totals]);

  async function run(fn: () => Promise<unknown>): Promise<boolean> {
    setActionError(null);
    setBusy(true);
    try {
      await fn();
      return true;
    } catch (err) {
      setActionError(actionErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function confirmClearBudget() {
    const message = 'This removes categories, planned amounts, and every monthly entry.';
    const confirmed = await confirmAction('Clear budget?', message);
    if (!confirmed) return;
    setSetupOpen(false);
    await run(() => finances.clearBudget());
  }

  if (finances.loading && finances.lines.length === 0 && finances.txns.length === 0) {
    return <LoadingState label="Loading budget…" />;
  }

  return (
    <>
      <FinancesChrome
        desktop={desktop}
        kicker={budgetReady ? monthLabel(monthStart) : 'Household'}
        title="Budget">
        <ErrorText message={finances.error ? actionErrorMessage(finances.error) : actionError} />
        {!budgetReady ? (
          <EmptyState title="No budget yet" body="">
            {canManage ? (
              <Btn
                label={finances.budget?.setupStep ? 'Continue setup' : 'Set up budget'}
                onPress={() => setWizardOpen(true)}
                disabled={!finances.online || !finances.budget}
              />
            ) : (
              <Text style={styles.meta}>Ask a household admin to set the budget.</Text>
            )}
          </EmptyState>
        ) : (
          <>
            <MonthNav
              monthStart={monthStart}
              history={history}
              currency={finances.currency}
              onPrev={() => setMonthStart((value) => shiftMonth(value, -1))}
              onNext={() => setMonthStart((value) => shiftMonth(value, 1))}
              onSelect={setMonthStart}
            />
            <MonthStatus
              incomePlanned={totals.incomePlanned}
              expensePlanned={totals.expensePlanned}
              leftoverPlanned={totals.leftoverPlanned}
              status={monthStatus}
              currency={finances.currency}
              surplusSinkName={surplusSink?.name ?? null}
            />
            {canEnter && bankFeed.inbox.length > 0 ? (
              <Pressable
                style={styles.carryBanner}
                onPress={() => {
                  setActionError(null);
                  setFeedIntake(bankFeed.inbox);
                  setAddTxnsOpen(true);
                }}>
                <Text style={styles.carryBannerTitle}>
                  {bankFeed.inbox.length} bank transaction{bankFeed.inbox.length === 1 ? '' : 's'} to sort
                </Text>
                <Text style={styles.carryBannerMeta}>Tap to pick a category for each</Text>
              </Pressable>
            ) : null}
            {carryRows.length > 0 ? (
              <Pressable style={styles.carryBanner} onPress={() => setCarryOpen(true)}>
                <Text style={styles.carryBannerTitle}>
                  {carryRows.length} categor{carryRows.length === 1 ? 'y' : 'ies'} with over / under
                </Text>
                <Text style={styles.carryBannerMeta}>
                  {carryRows
                    .slice(0, 3)
                    .map((row) => `${row.name} ${formatCarryBalance(row.balance, (n) => formatMoney(n, finances.currency))}`)
                    .join(' · ')}
                  {carryRows.length > 3 ? '…' : ''}
                </Text>
              </Pressable>
            ) : null}
            <SpreadToggle
              value={spreadPeriodical}
              onChange={(value) => {
                setSpreadPeriodical(value);
                writeSpreadPeriodical(value);
              }}
            />
            {canEnter || canPlan ? (
              <View style={styles.actions}>
                {canEnter ? (
                  <Btn
                    label="Add item"
                    onPress={() => {
                      setAddingTo(null);
                      setEntryOpen(true);
                    }}
                    disabled={!finances.online}
                  />
                ) : null}
                {canEnter ? (
                  <Btn
                    label="Over / under"
                    variant="secondary"
                    onPress={() => setCarryOpen(true)}
                    disabled={!finances.online}
                  />
                ) : null}
                {canEnter ? (
                  <Btn
                    label="Add transactions"
                    variant="secondary"
                    onPress={() => {
                      setActionError(null);
                      setAddTxnsOpen(true);
                    }}
                    disabled={!finances.online}
                  />
                ) : null}
                {canEnter ? (
                  <Btn
                    label={bankFeed.inbox.length > 0 ? `Bank feed (${bankFeed.inbox.length})` : 'Bank feed'}
                    variant="secondary"
                    onPress={() => {
                      setActionError(null);
                      setBankFeedOpen(true);
                    }}
                    disabled={!finances.online}
                  />
                ) : null}
                {canPlan ? <Btn label="Edit plan" variant="secondary" onPress={() => setSetupOpen(true)} disabled={!finances.online} /> : null}
                {canPlan ? (
                  <Btn
                    label="Add category"
                    variant="secondary"
                    onPress={() => {
                      setEditing(null);
                      setParentForNew(null);
                      setDefaultKind('expense');
                      setLineOpen(true);
                    }}
                    disabled={!finances.online}
                  />
                ) : null}
                {canPlan ? (
                  <Btn
                    label="Clear budget"
                    variant="danger"
                    onPress={() => void confirmClearBudget()}
                    disabled={!finances.online || busy}
                  />
                ) : null}
              </View>
            ) : null}
            <LineGroup
              title="Income"
              groups={income}
              monthLines={monthLines}
              txns={monthTxns}
              currency={finances.currency}
              carryByLine={carryByLine}
              canManage={canManage}
              canEnter={canEnter}
              canRemoveTxn={(id) => {
                const txn = monthTxns.find((item) => item.id === id);
                return canEditBudgetTxn(role, txn?.createdBy, user?.id ?? null);
              }}
              spreadPeriodical={spreadPeriodical}
              onEdit={(line) => {
                setParentForNew(null);
                setEditing(finances.lines.find((item) => item.id === line.id) ?? line);
                setDefaultKind(line.kind);
                setLineOpen(true);
              }}
              onAdd={(line) => {
                setAddingTo(line);
                setEntryOpen(true);
              }}
              onAddSub={(line) => {
                setEditing(null);
                setParentForNew(finances.lines.find((item) => item.id === line.id) ?? line);
                setDefaultKind(line.kind);
                setLineOpen(true);
              }}
              onMove={(line, direction, amongIds) => void run(() => finances.moveLine(line.id, direction, amongIds))}
              onDeleteTxn={(id) => void run(() => finances.deleteTxn(id))}
            />
            <LineGroup
              title="Expenses"
              groups={expenses}
              monthLines={monthLines}
              txns={monthTxns}
              currency={finances.currency}
              carryByLine={carryByLine}
              canManage={canManage}
              canEnter={canEnter}
              canRemoveTxn={(id) => {
                const txn = monthTxns.find((item) => item.id === id);
                return canEditBudgetTxn(role, txn?.createdBy, user?.id ?? null);
              }}
              spreadPeriodical={spreadPeriodical}
              onEdit={(line) => {
                setParentForNew(null);
                setEditing(finances.lines.find((item) => item.id === line.id) ?? line);
                setDefaultKind(line.kind);
                setLineOpen(true);
              }}
              onAdd={(line) => {
                setAddingTo(line);
                setEntryOpen(true);
              }}
              onAddSub={(line) => {
                setEditing(null);
                setParentForNew(finances.lines.find((item) => item.id === line.id) ?? line);
                setDefaultKind(line.kind);
                setLineOpen(true);
              }}
              onMove={(line, direction, amongIds) => void run(() => finances.moveLine(line.id, direction, amongIds))}
              onDeleteTxn={(id) => void run(() => finances.deleteTxn(id))}
            />
            <PeriodicalSection
              lines={periodical}
              allLines={finances.lines}
              monthStart={monthStart}
              currency={finances.currency}
              canManage={canManage}
              onEdit={(line) => {
                setParentForNew(null);
                setEditing(line);
                setDefaultKind(line.kind);
                setLineOpen(true);
              }}
            />
          </>
        )}
      </FinancesChrome>
      <BudgetSetupWizard
        visible={wizardOpen}
        finances={finances}
        bankFeed={bankFeed}
        seed={wizardSeed}
        onClose={() => {
          setWizardOpen(false);
          setWizardSeed(null);
        }}
      />
      <BudgetEditScreen
        visible={setupOpen}
        finances={finances}
        onClose={() => setSetupOpen(false)}
        onRedoSetup={() => {
          setSetupOpen(false);
          setWizardSeed(setupStateFromLines(finances.lines));
          setWizardOpen(true);
        }}
      />
      <BudgetLineSheet
        visible={lineOpen}
        line={editing}
        lines={finances.lines}
        defaultKind={defaultKind}
        forcedParentId={parentForNew?.id ?? null}
        busy={busy}
        error={actionError}
        readOnly={!canManage}
        onClose={() => {
          setLineOpen(false);
          setParentForNew(null);
          setActionError(null);
        }}
        onSave={async (draft: BudgetLineDraft) => {
          const ok = await run(() => (editing ? finances.updateLine(editing.id, draft) : finances.createLine(draft)));
          if (ok) {
            setLineOpen(false);
            setParentForNew(null);
          }
        }}
        onDelete={
          editing
            ? async () => {
                const ok = await run(() => finances.deleteLine(editing.id));
                if (ok) {
                  setLineOpen(false);
                  setParentForNew(null);
                }
              }
            : undefined
        }
      />
      <BudgetEntrySheet
        visible={entryOpen}
        lines={finances.lines}
        selectedLineId={addingTo?.id ?? null}
        monthLabel={monthLabel(monthStart)}
        currency={finances.currency}
        busy={busy}
        error={actionError}
        onClose={() => {
          setEntryOpen(false);
          setAddingTo(null);
          setActionError(null);
        }}
        onSave={async (draft, line) => {
          const ok = await run(() =>
            finances.createTxn(line.id, { ...draft, date: defaultTxnDateForMonth(monthStart) }, monthStart),
          );
          if (ok) {
            setEntryOpen(false);
            setAddingTo(null);
          }
        }}
      />
      <CarryDashboardSheet
        visible={carryOpen}
        lines={finances.lines}
        carries={finances.carries}
        monthStart={monthStart}
        currency={finances.currency}
        busy={busy}
        error={actionError}
        onClose={() => {
          setCarryOpen(false);
          setActionError(null);
        }}
        onSync={async () => {
          await run(() => finances.syncCarryAccruals(monthStart));
        }}
        onClear={async (lineId) => {
          await run(() => finances.clearCarryBalance(lineId));
        }}
        onApply={async (lineId, targetLineId, amount) => {
          const ok = await run(() => finances.applyCarryToMonth(lineId, monthStart, amount, targetLineId));
          if (ok) setCarryOpen(false);
        }}
        onTransfer={async (fromLineId, toLineId, amount) => {
          await run(() => finances.transferCarry(fromLineId, toLineId, amount));
        }}
      />
      <AddTransactionsSheet
        visible={addTxnsOpen}
        lines={finances.lines}
        txns={finances.txns}
        currency={finances.currency}
        busy={busy}
        error={actionError}
        sharedIntake={sharedIntake}
        onSharedIntakeConsumed={() => setSharedIntake(null)}
        feedIntake={feedIntake}
        onFeedReconciled={(result) => bankFeed.markReconciled(result)}
        onClose={() => {
          clearStashedBudgetTxnShare();
          setSharedIntake(null);
          setFeedIntake(null);
          setAddTxnsOpen(false);
          setActionError(null);
        }}
        onAdded={(count) => setToast(`Added ${count} transaction${count === 1 ? '' : 's'}`)}
        onSave={async (rows) => {
          const ok = await run(() => finances.createImportedTxns(rows));
          if (!ok) throw new Error('Could not add transactions');
        }}
      />
      <BankFeedSheet
        visible={bankFeedOpen}
        feeds={bankFeed.feeds}
        accounts={bankFeed.accounts}
        inboxCount={bankFeed.inbox.length}
        userId={bankFeed.userId}
        canManage={canPlan}
        busy={busy}
        error={actionError}
        onClose={() => {
          setBankFeedOpen(false);
          setActionError(null);
        }}
        onConnect={async (startDate) => {
          const budgetId = finances.budget?.id;
          if (!budgetId) {
            setActionError('Set up your budget first');
            return;
          }
          await run(() => bankFeed.connect(budgetId, startDate));
        }}
        onPull={async (from, to) => {
          let added = 0;
          const ok = await run(async () => {
            added = await bankFeed.pullRange(from, to);
          });
          if (ok) {
            setToast(
              added > 0
                ? `${added} new bank transaction${added === 1 ? '' : 's'} pulled`
                : 'No new transactions in those dates',
            );
          }
          return ok;
        }}
        onSync={async () => {
          let added = 0;
          const ok = await run(async () => {
            added = await bankFeed.sync();
          });
          if (ok) setToast(added > 0 ? `${added} new bank transaction${added === 1 ? '' : 's'}` : 'No new transactions yet');
        }}
        onDisconnect={async (feed) => {
          const confirmed = await confirmAction(
            'Disconnect bank?',
            'New transactions stop coming in and unsorted ones are removed. Transactions already in your budget stay. To fully stop sharing, also remove Kinexus in your OpenFeed account.',
          );
          if (!confirmed) return;
          await run(() => bankFeed.disconnect(feed.id));
        }}
        onToggleAccount={async (account) => {
          await run(() => bankFeed.setAccountEnabled(account.id, !account.enabled));
        }}
        onReview={() => {
          setBankFeedOpen(false);
          setActionError(null);
          setFeedIntake(bankFeed.inbox);
          setAddTxnsOpen(true);
        }}
      />
      <Toast visible={toast !== null} message={toast ?? ''} onDismiss={() => setToast(null)} />
    </>
  );
}

function MonthNav({
  monthStart,
  history,
  currency,
  onPrev,
  onNext,
  onSelect,
}: {
  monthStart: string;
  history: ReturnType<typeof monthSummaries>;
  currency: string;
  onPrev: () => void;
  onNext: () => void;
  onSelect: (monthStart: string) => void;
}) {
  const { openMenu, toggleMenu, pick } = useFilterMenus();
  const current = history.find((item) => item.monthStart === monthStart);
  return (
    <View style={styles.monthNav}>
      <View style={styles.monthHead}>
        <Pressable onPress={onPrev} hitSlop={8} style={styles.monthBtn}>
          <Text style={styles.monthBtnLabel}>Prev</Text>
        </Pressable>
        <Text style={styles.monthTitle}>{monthLabel(monthStart)}</Text>
        <Pressable onPress={onNext} hitSlop={8} style={styles.monthBtn}>
          <Text style={styles.monthBtnLabel}>Next</Text>
        </Pressable>
      </View>
      {history.length > 0 ? (
        <FilterBar>
          <FilterDropdown<string>
            id="month"
            label="Month"
            value={monthStart}
            valueLabel={current ? `${current.label}${current.over ? ' · Over' : ''}` : monthLabel(monthStart)}
            active={Boolean(current?.over)}
            open={openMenu === 'month'}
            options={history.map((item) => ({
              value: item.monthStart,
              label: `${item.label} · ${item.over ? `${formatMoney(item.overBy, currency)} over` : 'On track'}`,
            }))}
            onToggle={toggleMenu}
            onSelect={pick(onSelect)}
          />
        </FilterBar>
      ) : null}
    </View>
  );
}

function SpreadToggle({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const { openMenu, toggleMenu, pick } = useFilterMenus();
  const open = openMenu === 'spread';
  return (
    <View style={[styles.toggleCard, open && styles.toggleCardOpen]} collapsable={false}>
      <Text style={styles.toggleTitle}>Periodical bills</Text>
      <FilterBar>
        <FilterDropdown<'due' | 'monthly'>
          id="spread"
          label="Show"
          value={value ? 'monthly' : 'due'}
          valueLabel={value ? 'Monthly amounts' : 'As they fall due'}
          active={value}
          open={open}
          options={[
            { value: 'due', label: 'As they fall due' },
            { value: 'monthly', label: 'As monthly amounts' },
          ]}
          onToggle={toggleMenu}
          onSelect={pick((next) => onChange(next === 'monthly'))}
        />
      </FilterBar>
      <Text style={styles.meta}>
        {value
          ? 'Every-second-month, quarterly, and yearly bills are divided into a monthly amount and shown in their categories.'
          : 'Only bills due this month sit in the list. The rest are under Periodical expenses.'}
      </Text>
    </View>
  );
}

function MonthStatus({
  incomePlanned,
  expensePlanned,
  leftoverPlanned,
  status,
  currency,
  surplusSinkName,
}: {
  incomePlanned: number;
  expensePlanned: number;
  leftoverPlanned: number;
  status: SpendStatus;
  currency: string;
  surplusSinkName?: string | null;
}) {
  const deficit = leftoverPlanned < 0;
  const surplus = leftoverPlanned > 0;
  const leftoverLabel = deficit ? 'Deficit' : leftoverPlanned === 0 ? 'Balanced' : 'Surplus';
  return (
    <View style={[styles.statusCard, deficit && styles.statusCardOver, surplus && styles.statusCardGood]}>
      <View style={styles.figures}>
        <Figure label="Income" value={formatMoney(incomePlanned, currency)} />
        <Figure label="Budgeted" value={formatMoney(expensePlanned, currency)} />
        <Figure
          label={leftoverLabel}
          value={formatMoney(Math.abs(leftoverPlanned), currency)}
          danger={deficit}
          good={surplus}
        />
      </View>
      <Text style={[styles.statusCopy, deficit && styles.statusCopyOver, surplus && styles.statusCopyGood]}>
        {deficit
          ? `${formatMoney(incomePlanned, currency)} income · ${formatMoney(expensePlanned, currency)} budgeted · ${formatMoney(Math.abs(leftoverPlanned), currency)} short this month.`
          : leftoverPlanned === 0
            ? `${formatMoney(incomePlanned, currency)} income matches ${formatMoney(expensePlanned, currency)} budgeted this month.`
            : `${formatMoney(incomePlanned, currency)} income · ${formatMoney(expensePlanned, currency)} budgeted · ${formatMoney(leftoverPlanned, currency)} surplus this month.`}
      </Text>
      {surplusSinkName ? (
        <Text style={styles.meta}>
          {deficit
            ? `Nothing extra is allocated to ${surplusSinkName} until spending is under income.`
            : leftoverPlanned === 0
              ? `Leftover after spending is allocated to ${surplusSinkName}.`
              : `Leftover after actual spending is allocated to ${surplusSinkName}.`}
        </Text>
      ) : null}
      <MoneyBar progress={status.budget > 0 ? status.spent / status.budget : status.spent > 0 ? 1 : 0} over={status.over} />
      <Text style={[styles.meta, status.over && styles.statusCopyOver]}>
        {status.over
          ? `Spent ${formatMoney(status.spent, currency)} so far — ${formatMoney(status.overBy, currency)} over the month’s budget.`
          : `Spent ${formatMoney(status.spent, currency)} so far · ${formatMoney(status.left, currency)} of the month’s budget left.`}
      </Text>
    </View>
  );
}

function Figure({ label, value, danger, good }: { label: string; value: string; danger?: boolean; good?: boolean }) {
  return (
    <View style={styles.figure}>
      <Text style={styles.figureLabel}>{label}</Text>
      <Text style={[styles.figureValue, danger && styles.figureDanger, good && styles.figureGood]}>{value}</Text>
    </View>
  );
}

function LineGroup({
  title,
  groups,
  monthLines,
  txns,
  currency,
  carryByLine,
  canManage,
  canEnter,
  canRemoveTxn,
  spreadPeriodical,
  onEdit,
  onAdd,
  onAddSub,
  onMove,
  onDeleteTxn,
}: {
  title: string;
  groups: BudgetLineGroup[];
  monthLines: FinanceBudgetLine[];
  txns: FinanceBudgetTxn[];
  currency: string;
  carryByLine: ReadonlyMap<string, number>;
  canManage: boolean;
  canEnter: boolean;
  canRemoveTxn: (id: string) => boolean;
  spreadPeriodical: boolean;
  onEdit: (line: FinanceBudgetLine) => void;
  onAdd: (line: FinanceBudgetLine) => void;
  onAddSub: (line: FinanceBudgetLine) => void;
  onMove: (line: FinanceBudgetLine, direction: -1 | 1, amongIds: readonly string[]) => void;
  onDeleteTxn: (id: string) => void;
}) {
  if (groups.length === 0) return null;
  const parentIds = groups.map((group) => group.parent.id);
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{title}</Text>
      {groups.map((group, index) => (
        <BudgetCategoryBlock
          key={group.parent.id}
          group={group}
          monthLines={monthLines}
          txns={txns}
          currency={currency}
          carryByLine={carryByLine}
          canManage={canManage}
          canEnter={canEnter}
          canRemoveTxn={canRemoveTxn}
          spreadPeriodical={spreadPeriodical}
          canMoveUp={index > 0}
          canMoveDown={index < groups.length - 1}
          onEdit={onEdit}
          onAdd={onAdd}
          onAddSub={onAddSub}
          onMove={onMove}
          onMoveParent={(direction) => onMove(group.parent, direction, parentIds)}
          onDeleteTxn={onDeleteTxn}
        />
      ))}
    </View>
  );
}

function BudgetCategoryBlock({
  group,
  monthLines,
  txns,
  currency,
  carryByLine,
  canManage,
  canEnter,
  canRemoveTxn,
  spreadPeriodical,
  canMoveUp,
  canMoveDown,
  onEdit,
  onAdd,
  onAddSub,
  onMove,
  onMoveParent,
  onDeleteTxn,
}: {
  group: BudgetLineGroup;
  monthLines: FinanceBudgetLine[];
  txns: FinanceBudgetTxn[];
  currency: string;
  carryByLine: ReadonlyMap<string, number>;
  canManage: boolean;
  canEnter: boolean;
  canRemoveTxn: (id: string) => boolean;
  spreadPeriodical: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onEdit: (line: FinanceBudgetLine) => void;
  onAdd: (line: FinanceBudgetLine) => void;
  onAddSub: (line: FinanceBudgetLine) => void;
  onMove: (line: FinanceBudgetLine, direction: -1 | 1, amongIds: readonly string[]) => void;
  onMoveParent: (direction: -1 | 1) => void;
  onDeleteTxn: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const childCount = group.children.length;
  const childIds = group.children.map((child) => child.id);
  return (
    <View style={styles.lineBlock}>
      <BudgetLineCard
        line={group.parent}
        monthLines={monthLines}
        txns={txns}
        currency={currency}
        carryBalance={carryByLine.get(group.parent.id) ?? 0}
        canManage={canManage}
        canEnter={canEnter}
        canRemoveTxn={canRemoveTxn}
        spreadPeriodical={spreadPeriodical}
        childCount={childCount}
        groupOpen={childCount > 0 ? expanded : undefined}
        onToggleGroup={childCount > 0 ? () => setExpanded((value) => !value) : undefined}
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
        onMove={onMoveParent}
        onEdit={() => onEdit(group.parent)}
        onAdd={() => onAdd(group.parent)}
        onAddSub={group.parent.parentId ? undefined : () => onAddSub(group.parent)}
        onDeleteTxn={onDeleteTxn}
      />
      {childCount > 0 && expanded
        ? group.children.map((child, index) => (
            <View key={child.id} style={styles.subLine}>
              <BudgetLineCard
                line={child}
                monthLines={monthLines}
                txns={txns}
                currency={currency}
                carryBalance={carryByLine.get(child.id) ?? 0}
                canManage={canManage}
                canEnter={canEnter}
                canRemoveTxn={canRemoveTxn}
                spreadPeriodical={spreadPeriodical}
                nested
                canMoveUp={index > 0}
                canMoveDown={index < group.children.length - 1}
                onMove={(direction) => onMove(child, direction, childIds)}
                onEdit={() => onEdit(child)}
                onAdd={() => onAdd(child)}
                onDeleteTxn={onDeleteTxn}
              />
            </View>
          ))
        : null}
    </View>
  );
}

function BudgetLineCard({
  line,
  monthLines,
  txns,
  currency,
  carryBalance = 0,
  canManage,
  canEnter,
  canRemoveTxn,
  spreadPeriodical,
  nested,
  childCount = 0,
  groupOpen,
  onToggleGroup,
  canMoveUp,
  canMoveDown,
  onMove,
  onEdit,
  onAdd,
  onAddSub,
  onDeleteTxn,
}: {
  line: FinanceBudgetLine;
  monthLines: FinanceBudgetLine[];
  txns: FinanceBudgetTxn[];
  currency: string;
  carryBalance?: number;
  canManage: boolean;
  canEnter: boolean;
  canRemoveTxn: (id: string) => boolean;
  spreadPeriodical: boolean;
  nested?: boolean;
  childCount?: number;
  groupOpen?: boolean;
  onToggleGroup?: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMove?: (direction: -1 | 1) => void;
  onEdit: () => void;
  onAdd: () => void;
  onAddSub?: () => void;
  onDeleteTxn: (id: string) => void;
}) {
  const [entriesOpen, setEntriesOpen] = useState(false);
  const grouped = childCount > 0;
  const open = grouped ? Boolean(groupOpen) : entriesOpen;
  const entries = useMemo(() => txnsForBudgetLine(txns, line.id), [line.id, txns]);
  const rolled = useMemo(() => rollupLine(line, monthLines), [line, monthLines]);
  const status = spendStatus(rolled.planned, rolled.spent);
  const capture = Boolean(line.captureSurplus);
  const expected = !grouped && variableBillExpected({ ...line, ...rolled });
  const meta = grouped
    ? `${childCount} ${childCount === 1 ? 'subcategory' : 'subcategories'} · ${open ? 'hide' : 'show'}`
    : `${entries.length > 0 ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}` : 'No entries'}${open ? ' · hide' : ' · show'}`;
  return (
    <View style={[styles.line, nested && styles.lineNested]}>
      <Pressable
        onPress={() => (grouped ? onToggleGroup?.() : setEntriesOpen((value) => !value))}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.lineHead}>
        <View style={styles.lineHeadRow}>
          <View style={styles.previewCopy}>
            <Text style={[styles.lineName, nested && styles.subName]}>{line.name}</Text>
            <View style={styles.lineFigures}>
              <Figure
                label={capture ? 'Target' : expected ? 'Expected' : 'Budget'}
                value={`${expected ? '≈ ' : ''}${formatMoney(status.budget, currency)}`}
              />
              <Figure label={capture ? 'Allocated' : 'Spent'} value={formatMoney(status.spent, currency)} good={capture && status.spent > 0} />
              <Figure
                label={
                  capture
                    ? status.over
                      ? 'Above target'
                      : status.budget > 0
                        ? 'To target'
                        : 'Leftover'
                    : line.kind === 'income'
                      ? status.over
                        ? 'Over set'
                        : 'To go'
                      : status.over
                        ? 'Over by'
                        : 'Left'
                }
                value={formatMoney(status.over ? status.overBy : status.left, currency)}
                danger={!capture && line.kind === 'expense' && status.over}
                good={capture && status.over}
              />
            </View>
            <Text style={styles.lineMeta}>
              {capture ? 'Leftover after spending is allocated here · ' : line.autoApply ? 'Direct debit · ' : ''}
              {line.cadence === 'monthly'
                ? ''
                : spreadPeriodical
                  ? `${cadenceLabel(line.cadence)} · as monthly · `
                  : `${cadenceLabel(line.cadence)} · due ${cadenceDueLabel(line.cadence, line.anchorMonth)} · `}
              {meta}
            </Text>
            {carryBalance !== 0 ? (
              <Text style={[styles.carryNote, carryBalance < 0 ? styles.carryNoteOver : styles.carryNoteUnder]}>
                Running {formatCarryBalance(carryBalance, (n) => formatMoney(n, currency))}
              </Text>
            ) : null}
          </View>
          {grouped ? <Text style={styles.chevron}>{open ? '▾' : '▸'}</Text> : null}
        </View>
      </Pressable>
      <View style={styles.lineTrack}>
        <View style={styles.lineBar}>
          <MoneyBar progress={lineProgress(rolled)} over={!capture && status.over && line.kind === 'expense'} />
        </View>
        {canEnter ? (
          <Pressable
            onPress={(event) => {
              event.stopPropagation?.();
              onAdd();
            }}
            accessibilityRole="button"
            accessibilityLabel={line.kind === 'income' ? `Add income to ${line.name}` : `Add expense to ${line.name}`}
            style={({ pressed }) => [styles.addBtn, pressed && styles.addBtnPressed]}>
            <Text style={styles.addBtnLabel}>Add</Text>
          </Pressable>
        ) : null}
      </View>
      {canManage ? (
        <View style={styles.lineActions}>
          {onMove ? (
            <>
              <Pressable
                onPress={(event) => {
                  event.stopPropagation?.();
                  onMove(-1);
                }}
                disabled={!canMoveUp}
                hitSlop={8}>
                <Text style={[styles.edit, !canMoveUp && styles.moveDisabled]}>Up</Text>
              </Pressable>
              <Pressable
                onPress={(event) => {
                  event.stopPropagation?.();
                  onMove(1);
                }}
                disabled={!canMoveDown}
                hitSlop={8}>
                <Text style={[styles.edit, !canMoveDown && styles.moveDisabled]}>Down</Text>
              </Pressable>
            </>
          ) : null}
          <Pressable
            onPress={(event) => {
              event.stopPropagation?.();
              onEdit();
            }}
            hitSlop={8}>
            <Text style={styles.edit}>Edit</Text>
          </Pressable>
          {onAddSub ? (
            <Pressable
              onPress={(event) => {
                event.stopPropagation?.();
                onAddSub();
              }}
              hitSlop={8}>
              <Text style={styles.edit}>Add subcategory</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {open && !grouped ? (
        entries.length === 0 ? (
          <Text style={styles.lineMeta}>No entries this month.</Text>
        ) : (
          <View style={styles.entries}>
            {entries.map((txn) => (
              <View key={txn.id} style={styles.txnRow}>
                <Text style={styles.txnDate}>{formatTxnDate(txn.date)}</Text>
                <Text style={styles.txnDesc} numberOfLines={2}>
                  {txn.description}
                </Text>
                <Text
                  style={[
                    styles.txnAmount,
                    line.kind === 'expense' && txn.amount > 0 ? styles.txnReturn : null,
                  ]}>
                  {formatMoney(budgetTxnDisplayAmount(txn.amount, line.kind), currency)}
                </Text>
                {canRemoveTxn(txn.id) ? (
                  <Pressable onPress={() => onDeleteTxn(txn.id)} hitSlop={8}>
                    <Text style={styles.remove}>Remove</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
          </View>
        )
      ) : null}
      {open && grouped && entries.length > 0 ? (
        <View style={styles.entries}>
          {entries.map((txn) => (
            <View key={txn.id} style={styles.txnRow}>
              <Text style={styles.txnDate}>{formatTxnDate(txn.date)}</Text>
              <Text style={styles.txnDesc} numberOfLines={2}>
                {txn.description}
              </Text>
              <Text
                style={[
                  styles.txnAmount,
                  line.kind === 'expense' && txn.amount > 0 ? styles.txnReturn : null,
                ]}>
                {formatMoney(budgetTxnDisplayAmount(txn.amount, line.kind), currency)}
              </Text>
              {canRemoveTxn(txn.id) ? (
                <Pressable onPress={() => onDeleteTxn(txn.id)} hitSlop={8}>
                  <Text style={styles.remove}>Remove</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function PeriodicalSection({
  lines,
  allLines,
  monthStart,
  currency,
  canManage,
  onEdit,
}: {
  lines: FinanceBudgetLine[];
  allLines: readonly FinanceBudgetLine[];
  monthStart: string;
  currency: string;
  canManage: boolean;
  onEdit: (line: FinanceBudgetLine) => void;
}) {
  const [open, setOpen] = useState(false);
  const currentMonth = Number(monthStart.slice(5, 7));
  if (lines.length === 0) return null;
  return (
    <View style={styles.group}>
      <Pressable
        onPress={() => setOpen((value) => !value)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.periodicalHead}>
        <View style={styles.previewCopy}>
          <Text style={styles.groupTitle}>Periodical expenses</Text>
          <Text style={styles.meta}>
            {open ? 'Hide' : 'Show'} {lines.length} {lines.length === 1 ? 'bill' : 'bills'} that don’t fall in {monthLabel(monthStart)}
          </Text>
        </View>
        <Text style={styles.chevron}>{open ? '▾' : '▸'}</Text>
      </Pressable>
      {open
        ? lines.map((line) => {
            const due = cadenceDueMonths(line.cadence, line.anchorMonth);
            return (
              <View key={line.id} style={styles.periodicalRow}>
                <Text style={styles.lineName}>{linePathName(line, allLines)}</Text>
                <Text style={styles.lineMeta}>
                  {line.kind === 'income' ? 'Income · ' : ''}
                  {cadenceLabel(line.cadence)} · {formatMoney(line.planned, currency)}
                  {line.autoApply ? ' · Direct debit' : ''}
                </Text>
                <View style={styles.monthChips}>
                  {due.map((month) => (
                    <View key={month} style={[styles.monthChip, month === currentMonth && styles.monthChipOn]}>
                      <Text style={[styles.monthChipLabel, month === currentMonth && styles.monthChipLabelOn]}>
                        {MONTH_SHORT_NAMES[month - 1]}
                      </Text>
                    </View>
                  ))}
                </View>
                {canManage ? (
                  <Pressable onPress={() => onEdit(line)} hitSlop={8}>
                    <Text style={styles.edit}>Edit</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })
        : null}
    </View>
  );
}

function formatTxnDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  });
}

const styles = StyleSheet.create({
  statusCard: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 12,
  },
  statusCardOver: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerBg,
  },
  statusCardGood: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  figures: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  figure: { flex: 1, minWidth: 96, gap: 2 },
  figureLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  figureValue: { color: colors.text, fontSize: 18, fontWeight: '800' },
  figureDanger: { color: colors.danger },
  figureGood: { color: colors.accent },
  statusCopy: { color: colors.text, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  statusCopyOver: { color: colors.danger },
  statusCopyGood: { color: colors.accent },
  meta: { color: colors.textMuted, fontSize: 13 },
  toggleCard: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 10,
    overflow: 'visible',
    zIndex: 1,
  },
  toggleCardOpen: { zIndex: 50, elevation: 50 },
  toggleTitle: { color: colors.text, fontSize: 13, fontWeight: '800', textTransform: 'uppercase' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  carryBanner: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 4,
  },
  carryBannerTitle: { color: colors.text, fontSize: 14, fontWeight: '800' },
  carryBannerMeta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  carryNote: { fontSize: 12, fontWeight: '700' },
  carryNoteOver: { color: colors.danger },
  carryNoteUnder: { color: colors.accent },
  monthNav: { gap: 10 },
  monthHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  monthTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  monthBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  monthBtnLabel: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  group: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 10,
  },
  groupTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  lineBlock: { gap: 0 },
  line: { gap: 6, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
  lineNested: { borderTopWidth: 0, paddingTop: 4 },
  subLine: { paddingLeft: 16, borderLeftWidth: 2, borderLeftColor: colors.border, marginLeft: 4 },
  subName: { fontSize: 15, fontWeight: '700' },
  lineHead: { gap: 8 },
  lineHeadRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  previewCopy: { flex: 1, minWidth: 0, gap: 8 },
  lineName: { color: colors.text, fontSize: 16, fontWeight: '800' },
  lineFigures: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  lineMeta: { color: colors.textDim, fontSize: 12 },
  lineTrack: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lineBar: { flex: 1, minWidth: 0, justifyContent: 'center' },
  addBtn: {
    flexShrink: 0,
    minHeight: 44,
    minWidth: 72,
    paddingHorizontal: 18,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnPressed: { opacity: 0.86 },
  addBtnLabel: { color: colors.bg, fontSize: 16, fontWeight: '800' },
  lineActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  edit: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  moveDisabled: { color: colors.textDim },
  remove: { color: colors.danger, fontSize: 12, fontWeight: '700' },
  entries: { gap: 4 },
  txnRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 4 },
  txnDate: { color: colors.textDim, fontSize: 12, width: 64 },
  txnDesc: { color: colors.text, fontSize: 13, flex: 1, minWidth: 0, lineHeight: 18 },
  txnAmount: { color: colors.text, fontSize: 12, fontWeight: '700', flexShrink: 0 },
  txnReturn: { color: colors.accent },
  periodicalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  chevron: { color: colors.textMuted, fontSize: 18, fontWeight: '700' },
  periodicalRow: { gap: 6, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  monthChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  monthChip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  monthChipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  monthChipLabel: { color: colors.textMuted, fontSize: 11, fontWeight: '700' },
  monthChipLabelOn: { color: colors.accent },
});
