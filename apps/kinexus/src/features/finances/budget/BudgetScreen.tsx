import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import {
  budgetLineGroups,
  budgetTotals,
  canEditBudgetTxn,
  canEnterBudgetAmounts,
  canManageBudgetPlan,
  appliedCarryByLine,
  carryDashboardRows,
  cadenceDueLabel,
  cadenceDueMonths,
  cadenceLabel,
  childrenOf,
  defaultTxnDateForMonth,
  deferredPeriodicalLines,
  effectiveIncome,
  ignoredBudgetTxns,
  isBudgetSet,
  isSurplusCaptureLine,
  linePathName,
  linesForMonth,
  MONTH_SHORT_NAMES,
  monthLabel,
  monthStartIso,
  monthSummaries,
  monthUnspent,
  repeatCycleLabel,
  rollupLine,
  shiftMonth,
  spendStatus,
  surplusCaptureLine,
  txnsInMonth,
  visibleLinesForMonth,
  variableBillExpected,
  budgetPaceHealth,
  monthBudgetPaceHealth,
  type BudgetLineGroup,
  type BudgetPaceHealth,
  type FinanceBudgetLine,
  type FinanceBudgetLineKind,
  type FinanceBudgetTxn,
  type SpendStatus,
  type StatementAssignment,
} from '@kinexus/domain';

import { Btn, ErrorText } from '@/src/features/household/ui';
import { FinancesChrome } from '@/src/features/finances/FinancesShared';
import { BudgetEntrySheet, BudgetLineSheet } from '@/src/features/finances/sheets';
import { AddTransactionsSheet } from '@/src/features/finances/budget/AddTransactionsSheet';
import { BudgetReclassifySheet } from '@/src/features/finances/budget/BudgetReclassifySheet';
import { CarryDashboardSheet } from '@/src/features/finances/budget/CarryDashboardSheet';
import { CategoryTxnsSheet } from '@/src/features/finances/budget/CategoryTxnsSheet';
import { BudgetReportSheet } from '@/src/features/finances/budget/BudgetReportSheet';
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
import { Sheet } from '@/src/features/meals/meals-kit';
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

function carrySettleKey(householdId: string, monthStart: string): string {
  return `kinexus.budget.carrySettle.${householdId}.${monthStart.slice(0, 7)}`;
}

function readCarrySettleHandled(householdId: string | null | undefined, monthStart: string): boolean {
  if (!householdId) return false;
  try {
    const value = globalThis.localStorage?.getItem(carrySettleKey(householdId, monthStart));
    return value === 'done' || value === 'skip';
  } catch {
    return false;
  }
}

function writeCarrySettleHandled(
  householdId: string | null | undefined,
  monthStart: string,
  status: 'done' | 'skip',
) {
  if (!householdId) return;
  try {
    globalThis.localStorage?.setItem(carrySettleKey(householdId, monthStart), status);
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
  const { role, activeHousehold } = useHousehold();
  const router = useRouter();
  const householdId = activeHousehold?.id ?? null;
  const params = useLocalSearchParams<{
    addTransactions?: string | string[];
    bankFeed?: string | string[];
    reason?: string | string[];
    setup?: string | string[];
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
  const [moreOpen, setMoreOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [carryOpen, setCarryOpen] = useState(false);
  const [carrySettleMode, setCarrySettleMode] = useState(false);
  const [addTxnsOpen, setAddTxnsOpen] = useState(false);
  const [subPick, setSubPick] = useState<{ parent: FinanceBudgetLine; purpose: 'add' | 'txns' | 'edit' } | null>(null);
  const [txnsLine, setTxnsLine] = useState<FinanceBudgetLine | null>(null);
  const [sharedIntake, setSharedIntake] = useState<StashedBudgetTxnShare | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [addingTo, setAddingTo] = useState<FinanceBudgetLine | null>(null);
  const [classifying, setClassifying] = useState<FinanceBudgetTxn[]>([]);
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

  // Open bank feed from Assets, or return from OpenFeed (/finances?bankFeed=open|connected|error…).
  useEffect(() => {
    const flag = Array.isArray(params.bankFeed) ? params.bankFeed[0] : params.bankFeed;
    if (!flag) return;
    if (flag === 'open') {
      setBankFeedOpen(true);
      router.replace('/finances');
      return;
    }
    const reason = Array.isArray(params.reason) ? params.reason[0] : params.reason;
    if (flag === 'connected') {
      setToast('Bank connected — transactions will appear shortly');
    } else {
      setActionError(bankFeedErrorMessage(reason));
    }
    setBankReturn(true);
    router.replace('/finances');
  }, [params.bankFeed, params.reason, router]);

  // From the onboarding wizard: /finances?setup=open opens budget setup.
  useEffect(() => {
    const flag = Array.isArray(params.setup) ? params.setup[0] : params.setup;
    if (flag !== 'open' || !canManage || !finances.budget) return;
    // Already set up: start from the current plan, like "Redo setup".
    if (finances.budget.setupCompletedAt && finances.lines.length > 0) {
      setWizardSeed(setupStateFromLines(finances.lines));
    }
    setWizardOpen(true);
    // setParams, not replace: replacing remounts this screen and drops wizardOpen.
    router.setParams({ setup: undefined });
  }, [canManage, finances.budget, finances.lines, params.setup, router]);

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
  const currentMonthStart = monthStartIso();
  const settlePrevMonthStart = shiftMonth(currentMonthStart, -1);
  const [settleHandled, setSettleHandled] = useState(() =>
    readCarrySettleHandled(householdId, currentMonthStart),
  );
  useEffect(() => {
    setSettleHandled(readCarrySettleHandled(householdId, currentMonthStart));
  }, [currentMonthStart, householdId]);
  const showSettleCue =
    canEnter &&
    monthStart === currentMonthStart &&
    carryRows.length > 0 &&
    !settleHandled;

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
  const monthPace = useMemo(
    () => monthBudgetPaceHealth(monthLines, { monthStart }),
    [monthLines, monthStart],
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
    () =>
      budgetLineGroups(
        visibleLines.filter((line) => line.kind === 'expense' && !isSurplusCaptureLine(line)),
      ),
    [visibleLines],
  );
  const unspent = useMemo(() => monthUnspent(totals), [totals]);
  const incomeEffective = useMemo(() => effectiveIncome(totals), [totals]);
  const periodical = useMemo(
    () => deferredPeriodicalLines(finances.lines, monthLines, monthStart, monthView),
    [finances.lines, monthLines, monthStart, monthView],
  );
  const ignoredTxns = useMemo(() => ignoredBudgetTxns(monthTxns), [monthTxns]);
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

  function standingLine(line: FinanceBudgetLine): FinanceBudgetLine {
    return finances.lines.find((item) => item.id === line.id) ?? line;
  }

  function openCategoryAdd(line: FinanceBudgetLine) {
    const kids = childrenOf(monthLines, line.id);
    if (kids.length > 0) {
      setSubPick({ parent: line, purpose: 'add' });
      return;
    }
    setAddingTo(standingLine(line));
    setEntryOpen(true);
  }

  function openCategoryCard(line: FinanceBudgetLine) {
    const kids = childrenOf(monthLines, line.id);
    if (kids.length > 0) {
      setSubPick({ parent: line, purpose: 'txns' });
      return;
    }
    setTxnsLine(standingLine(line));
  }

  function openCategoryEdit(line: FinanceBudgetLine) {
    const kids = childrenOf(monthLines, line.id);
    if (kids.length > 0) {
      setSubPick({ parent: line, purpose: 'edit' });
      return;
    }
    setParentForNew(null);
    setEditing(standingLine(line));
    setDefaultKind(line.kind);
    setLineOpen(true);
  }

  function beginLineEdit(line: FinanceBudgetLine) {
    setParentForNew(null);
    setEditing(standingLine(line));
    setDefaultKind(line.kind);
    setLineOpen(true);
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
              lines={finances.lines}
              txns={finances.txns}
              currency={finances.currency}
              onPrev={() => setMonthStart((value) => shiftMonth(value, -1))}
              onNext={() => setMonthStart((value) => shiftMonth(value, 1))}
              onSelect={setMonthStart}
            />
            <MonthStatus
              incomePlanned={incomeEffective}
              incomeReceivedExtra={Math.max(0, totals.incomeSpent - totals.incomePlanned)}
              expensePlanned={totals.expensePlanned}
              leftoverPlanned={incomeEffective - totals.expensePlanned}
              unspent={unspent}
              status={monthStatus}
              pace={monthPace}
              currency={finances.currency}
              leftoverLabelName={surplusSink?.name ?? 'Leftover'}
              spreadPeriodical={spreadPeriodical}
              onSpreadChange={(value) => {
                setSpreadPeriodical(value);
                writeSpreadPeriodical(value);
              }}
            />
            {canEnter || canPlan || bankFeed.inbox.length > 0 || showSettleCue ? (
              <View style={styles.actionsHud}>
                {canEnter && bankFeed.inbox.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={!finances.online}
                    onPress={() => {
                      setActionError(null);
                      setFeedIntake(bankFeed.inbox);
                      setAddTxnsOpen(true);
                    }}
                    style={({ pressed }) => [
                      styles.actionCue,
                      styles.actionCueBank,
                      pressed && styles.actionCuePressed,
                      !finances.online && styles.actionCueDisabled,
                    ]}>
                    <Text style={[styles.actionCueLabel, styles.actionCueLabelBank]}>
                      {bankFeed.inbox.length} bank to sort
                    </Text>
                    <Text style={[styles.actionCueChevron, styles.actionCueLabelBank]}>›</Text>
                  </Pressable>
                ) : null}
                {showSettleCue ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={!finances.online}
                    onPress={() => {
                      setActionError(null);
                      setCarrySettleMode(true);
                      setCarryOpen(true);
                      void finances.syncCarryAccruals(monthStart).catch(() => undefined);
                    }}
                    style={({ pressed }) => [
                      styles.actionCue,
                      styles.actionCueCarry,
                      pressed && styles.actionCuePressed,
                      !finances.online && styles.actionCueDisabled,
                    ]}>
                    <Text style={styles.actionCueLabel}>Settle {monthLabel(settlePrevMonthStart)}</Text>
                    <Text style={styles.actionCueChevron}>›</Text>
                  </Pressable>
                ) : null}
                {canEnter || canPlan ? (
                  <View style={styles.actionsHudRow}>
                    {canEnter ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={!finances.online}
                        onPress={() => {
                          setAddingTo(null);
                          setEntryOpen(true);
                        }}
                        style={({ pressed }) => [
                          styles.addItemBtn,
                          pressed && styles.addItemBtnPressed,
                          !finances.online && styles.actionCueDisabled,
                        ]}>
                        <Text style={styles.addItemBtnLabel}>Add item</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ expanded: moreOpen }}
                      disabled={!finances.online}
                      onPress={() => setMoreOpen(true)}
                      style={({ pressed }) => [
                        styles.moreMenuBtn,
                        moreOpen && styles.moreMenuBtnOpen,
                        pressed && styles.moreMenuBtnPressed,
                        !finances.online && styles.actionCueDisabled,
                      ]}>
                      <Text style={styles.moreMenuBtnLabel}>More</Text>
                      <Text style={styles.moreMenuBtnCaret}>{moreOpen ? '▴' : '▾'}</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : null}
            <LineGroup
              title="Income"
              groups={income}
              monthLines={monthLines}
              monthStart={monthStart}
              currency={finances.currency}
              canManage={canManage}
              canEnter={canEnter}
              spreadPeriodical={spreadPeriodical}
              onEdit={(line) => openCategoryEdit(line)}
              onAdd={(line) => openCategoryAdd(line)}
              onOpen={(line) => openCategoryCard(line)}
            />
            <LineGroup
              title="Expenses"
              groups={expenses}
              monthLines={monthLines}
              monthStart={monthStart}
              currency={finances.currency}
              canManage={canManage}
              canEnter={canEnter}
              spreadPeriodical={spreadPeriodical}
              onEdit={(line) => openCategoryEdit(line)}
              onAdd={(line) => openCategoryAdd(line)}
              onOpen={(line) => openCategoryCard(line)}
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
            <IgnoredSection
              txns={ignoredTxns}
              currency={finances.currency}
              canEditTxn={(id) => {
                const txn = ignoredTxns.find((item) => item.id === id);
                return canEditBudgetTxn(role, txn?.createdBy, user?.id ?? null);
              }}
              onReclassifyTxn={(txn) => {
                setActionError(null);
                setClassifying([txn]);
              }}
              onDeleteTxn={(id) => void run(() => finances.deleteTxn(id))}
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
        onAddSub={
          editing && !editing.parentId
            ? () => {
                setParentForNew(editing);
                setEditing(null);
                setDefaultKind(editing.kind);
              }
            : undefined
        }
        onRemoveSub={
          editing && !editing.parentId
            ? async (child) => {
                const confirmed = await confirmAction(
                  `Remove ${child.name}?`,
                  'Its entries move to Other. This cannot be undone.',
                );
                if (!confirmed) return;
                await run(() => finances.deleteLine(child.id));
              }
            : undefined
        }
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
                const kids = finances.lines.filter((item) => item.parentId === editing.id);
                const confirmed = await confirmAction(
                  kids.length > 0 ? `Remove ${editing.name} & subcategories?` : `Remove ${editing.name}?`,
                  kids.length > 0
                    ? 'Subcategories and this category go. Entries move to Other.'
                    : 'Its entries move to Other.',
                );
                if (!confirmed) return;
                const ok = await run(() => finances.deleteLine(editing.id));
                if (ok) {
                  setLineOpen(false);
                  setParentForNew(null);
                }
              }
            : undefined
        }
      />
      <Sheet visible={moreOpen} title="More" onClose={() => setMoreOpen(false)}>
        <View style={styles.moreList}>
          {canEnter ? (
            <MoreRow
              label={bankFeed.inbox.length > 0 ? `Bank feed (${bankFeed.inbox.length})` : 'Bank feed'}
              onPress={() => {
                setMoreOpen(false);
                setActionError(null);
                setBankFeedOpen(true);
              }}
            />
          ) : null}
          {canEnter ? (
            <MoreRow
              label="Add transactions"
              onPress={() => {
                setMoreOpen(false);
                setActionError(null);
                setAddTxnsOpen(true);
              }}
            />
          ) : null}
          {canEnter ? (
            <MoreRow
              label="Over / under"
              onPress={() => {
                setMoreOpen(false);
                setCarrySettleMode(false);
                setCarryOpen(true);
              }}
            />
          ) : null}
          <MoreRow
            label="Budget report"
            onPress={() => {
              setMoreOpen(false);
              setReportOpen(true);
            }}
          />
          {canPlan ? (
            <MoreRow
              label="Edit plan"
              onPress={() => {
                setMoreOpen(false);
                setSetupOpen(true);
              }}
            />
          ) : null}
          {canPlan ? (
            <MoreRow
              label="Add category"
              onPress={() => {
                setMoreOpen(false);
                setEditing(null);
                setParentForNew(null);
                setDefaultKind('expense');
                setLineOpen(true);
              }}
            />
          ) : null}
          {canPlan ? (
            <MoreRow
              label="Clear budget"
              danger
              onPress={() => {
                setMoreOpen(false);
                void confirmClearBudget();
              }}
            />
          ) : null}
        </View>
      </Sheet>
      <BudgetReportSheet
        visible={reportOpen}
        lines={finances.lines}
        txns={finances.txns}
        endMonth={monthStart}
        currency={finances.currency}
        onClose={() => setReportOpen(false)}
      />
      <BudgetEntrySheet
        visible={entryOpen}
        lines={finances.lines}
        monthLines={monthLines}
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
      <Sheet
        visible={Boolean(subPick)}
        title={
          subPick
            ? subPick.purpose === 'edit'
              ? `Edit ${subPick.parent.name}`
              : subPick.parent.name
            : 'Category'
        }
        onClose={() => setSubPick(null)}>
        <View style={styles.subPickList}>
          {(subPick
            ? subPick.purpose === 'edit'
              ? [subPick.parent, ...childrenOf(monthLines, subPick.parent.id)]
              : childrenOf(monthLines, subPick.parent.id)
            : []
          ).map((option) => {
            const isParent = Boolean(subPick && option.id === subPick.parent.id);
            const kids = isParent ? childrenOf(monthLines, option.id) : [];
            const txnCount = isParent
              ? monthTxns.filter(
                  (txn) =>
                    !txn.ignored &&
                    (txn.lineId === option.id || kids.some((kid) => kid.id === txn.lineId)),
                ).length
              : monthTxns.filter((txn) => !txn.ignored && txn.lineId === option.id).length;
            const rolled = rollupLine(option, monthLines);
            const status = spendStatus(rolled.planned, rolled.spent);
            const income = option.kind === 'income';
            const pace = budgetPaceHealth(
              {
                kind: option.kind,
                planned: rolled.planned,
                spent: rolled.spent,
                isBill: categoryBillMode(option, kids),
                captureSurplus: option.captureSurplus,
              },
              { monthStart },
            );
            const tracking = `${formatBudgetMoney(status.spent, finances.currency)} / ${formatBudgetMoney(status.budget, finances.currency)}`;
            const remainder = status.over
              ? income
                ? `Above ${formatBudgetMoney(status.overBy, finances.currency)}`
                : `Over ${formatBudgetMoney(status.overBy, finances.currency)}`
              : income
                ? `To go ${formatBudgetMoney(status.left, finances.currency)}`
                : `Left ${formatBudgetMoney(status.left, finances.currency)}`;
            const meta =
              subPick?.purpose === 'edit' && isParent
                ? 'Parent category'
                : `${txnCount} ${txnCount === 1 ? 'transaction' : 'transactions'}`;
            return (
              <Pressable
                key={option.id}
                accessibilityRole="button"
                accessibilityLabel={`${option.name}, ${meta}, ${tracking}, ${remainder}${pace ? `, ${pace.label}` : ''}`}
                onPress={() => {
                  const purpose = subPick?.purpose;
                  const standing = standingLine(option);
                  setSubPick(null);
                  if (purpose === 'add') {
                    setAddingTo(standing);
                    setEntryOpen(true);
                  } else if (purpose === 'edit') {
                    beginLineEdit(standing);
                  } else {
                    setTxnsLine(standing);
                  }
                }}
                style={({ pressed }) => [styles.subPickRow, pressed && styles.subPickRowPressed]}>
                <View style={styles.subPickCopy}>
                  <View style={styles.categoryCardTitleRow}>
                    <Text style={styles.subPickLabel}>{option.name}</Text>
                    {pace ? <PacePip health={pace} /> : null}
                  </View>
                  <Text style={styles.subPickMeta}>{meta}</Text>
                </View>
                <View style={styles.subPickFigures}>
                  <Text style={styles.subPickTracking}>{tracking}</Text>
                  <Text
                    style={[
                      styles.subPickRemainder,
                      !income && status.over && styles.figureDanger,
                      !income && pace?.level === 'amber' && styles.figureWarn,
                      income && status.spent > 0 && styles.figureGood,
                    ]}>
                    {remainder}
                  </Text>
                </View>
                <Text style={styles.subPickChevron}>›</Text>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
      <CategoryTxnsSheet
        visible={Boolean(txnsLine)}
        line={txnsLine}
        txns={finances.txns}
        currency={finances.currency}
        canEditTxn={(id) => {
          const txn = finances.txns.find((item) => item.id === id);
          return canEditBudgetTxn(role, txn?.createdBy, user?.id ?? null);
        }}
        onClose={() => setTxnsLine(null)}
        onReclassifyTxn={(txn) => {
          setTxnsLine(null);
          setActionError(null);
          setClassifying([txn]);
        }}
        onDeleteTxn={(id) => void run(() => finances.deleteTxn(id))}
      />
      <BudgetReclassifySheet
        visible={classifying.length > 0}
        txns={classifying}
        merchantIds={
          classifying[0]
            ? finances.txns.filter((txn) => txn.merchantKey === classifying[0]?.merchantKey).map((txn) => txn.id)
            : []
        }
        lines={finances.lines}
        currency={finances.currency}
        busy={busy}
        error={actionError}
        onClose={() => {
          setClassifying([]);
          setActionError(null);
        }}
        onSave={async (assignment: StatementAssignment, txnIds) => {
          if (txnIds.length === 0) return;
          const ok = await run(() => finances.reclassifyTxns({ assignment, txnIds }));
          if (ok) setClassifying([]);
        }}
      />
      <CarryDashboardSheet
        visible={carryOpen}
        lines={finances.lines}
        carries={finances.carries}
        monthStart={monthStart}
        settleMonthStart={settlePrevMonthStart}
        settleMode={carrySettleMode}
        currency={finances.currency}
        busy={busy}
        error={actionError}
        onClose={() => {
          setCarryOpen(false);
          setCarrySettleMode(false);
          setActionError(null);
        }}
        onFinished={(status) => {
          writeCarrySettleHandled(householdId, currentMonthStart, status);
          setSettleHandled(true);
          setCarryOpen(false);
          setCarrySettleMode(false);
          setActionError(null);
        }}
        onSync={async () => {
          await run(() => finances.syncCarryAccruals(monthStart));
        }}
        onClear={async (lineId) => {
          await run(() => finances.clearCarryBalance(lineId));
        }}
        onApply={async (lineId, targetLineId, amount) => {
          await run(() => finances.applyCarryToMonth(lineId, monthStart, amount, targetLineId));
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
        onFeedReconciled={async (result) => {
          if (result.replacements?.length) {
            await finances.replacePendingBudgetTxns(result.replacements);
          }
          await bankFeed.markReconciled(result);
        }}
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

function yearOfMonth(monthStart: string): number {
  const year = Number(monthStart.slice(0, 4));
  return Number.isFinite(year) ? year : new Date().getFullYear();
}

function MonthNav({
  monthStart,
  history,
  lines,
  txns,
  currency,
  onPrev,
  onNext,
  onSelect,
}: {
  monthStart: string;
  history: ReturnType<typeof monthSummaries>;
  lines: readonly FinanceBudgetLine[];
  txns: readonly FinanceBudgetTxn[];
  currency: string;
  onPrev: () => void;
  onNext: () => void;
  onSelect: (monthStart: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => yearOfMonth(monthStart));
  const options = useMemo(() => {
    const byMonth = new Map(history.map((item) => [item.monthStart, item]));
    return MONTH_SHORT_NAMES.map((label, index) => {
      const key = `${pickerYear}-${String(index + 1).padStart(2, '0')}-01`;
      const summary = byMonth.get(key);
      if (summary) {
        return {
          monthStart: key,
          label,
          spent: summary.expenseSpent,
          budget: summary.expensePlanned,
          over: summary.over,
        };
      }
      const totals = budgetTotals(linesForMonth(lines, txns, key));
      const status = spendStatus(totals.expensePlanned, totals.expenseSpent);
      return {
        monthStart: key,
        label,
        spent: totals.expenseSpent,
        budget: totals.expensePlanned,
        over: status.over,
      };
    });
  }, [history, lines, pickerYear, txns]);

  return (
    <>
      <View style={styles.monthNav}>
        <View style={styles.monthHead}>
          <Pressable onPress={onPrev} hitSlop={8} style={styles.monthBtn}>
            <Text style={styles.monthBtnLabel}>Prev</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            onPress={() => {
              setPickerYear(yearOfMonth(monthStart));
              setOpen(true);
            }}
            style={({ pressed }) => [styles.monthTitleBtn, pressed && styles.monthTitleBtnPressed]}>
            <Text style={styles.monthTitle}>{monthLabel(monthStart)}</Text>
            <Text style={styles.monthTitleChev}>▾</Text>
          </Pressable>
          <Pressable onPress={onNext} hitSlop={8} style={styles.monthBtn}>
            <Text style={styles.monthBtnLabel}>Next</Text>
          </Pressable>
        </View>
      </View>
      <Sheet
        visible={open}
        title=""
        onClose={() => setOpen(false)}
        header={
          <View style={styles.yearHead}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous year"
              hitSlop={8}
              onPress={() => setPickerYear((year) => year - 1)}
              style={({ pressed }) => [styles.yearBtn, pressed && styles.yearBtnPressed]}>
              <Text style={styles.yearBtnLabel}>‹</Text>
            </Pressable>
            <Text style={styles.yearTitle}>{pickerYear}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next year"
              hitSlop={8}
              onPress={() => setPickerYear((year) => year + 1)}
              style={({ pressed }) => [styles.yearBtn, pressed && styles.yearBtnPressed]}>
              <Text style={styles.yearBtnLabel}>›</Text>
            </Pressable>
          </View>
        }>
        <View style={styles.monthGrid}>
          {options.map((item) => {
            const selected = item.monthStart === monthStart;
            return (
              <Pressable
                key={item.monthStart}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  onSelect(item.monthStart);
                  setOpen(false);
                }}
                style={({ pressed }) => [
                  styles.monthTile,
                  selected && styles.monthTileSelected,
                  pressed && styles.monthTilePressed,
                ]}>
                <Text style={[styles.monthTileLabel, selected && styles.monthTileLabelSelected]} numberOfLines={1}>
                  {item.label}
                </Text>
                <Text
                  style={[
                    styles.monthTileSpend,
                    selected && styles.monthTileSpendSelected,
                    item.over && styles.figureDanger,
                  ]}
                  numberOfLines={1}>
                  {formatBudgetMoney(item.spent, currency)} / {formatBudgetMoney(item.budget, currency)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </>
  );
}

function MoreRow({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.moreRow, pressed && styles.moreRowPressed]}>
      <Text style={[styles.moreRowLabel, danger && styles.moreRowDanger]}>{label}</Text>
    </Pressable>
  );
}

/** Budget screen amounts: symbol only (e.g. $1,234), never AUD / A$. */
function formatBudgetMoney(amount: number, currency: string): string {
  if (!Number.isFinite(amount)) return '—';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency || 'AUD',
      currencyDisplay: 'narrowSymbol',
    }).format(amount);
  } catch {
    return amount.toFixed(2);
  }
}

function MonthStatus({
  incomePlanned,
  incomeReceivedExtra,
  expensePlanned,
  leftoverPlanned,
  unspent,
  status,
  pace,
  currency,
  leftoverLabelName,
  spreadPeriodical,
  onSpreadChange,
}: {
  incomePlanned: number;
  incomeReceivedExtra: number;
  expensePlanned: number;
  leftoverPlanned: number;
  unspent: number;
  status: SpendStatus;
  pace: BudgetPaceHealth | null;
  currency: string;
  leftoverLabelName: string;
  spreadPeriodical: boolean;
  onSpreadChange: (value: boolean) => void;
}) {
  const deficit = leftoverPlanned < 0;
  const surplus = leftoverPlanned > 0;
  const planLabel = deficit ? 'Deficit' : leftoverPlanned === 0 ? 'Balanced' : 'Surplus';
  const spendProgress = status.budget > 0 ? status.spent / status.budget : status.spent > 0 ? 1 : 0;
  const spendPct = Math.round(Math.min(100, Math.max(0, spendProgress * 100)));
  const paceTone = pace?.level ?? (status.over ? 'red' : null);
  return (
    <View style={[styles.statusCard, deficit && styles.statusCardOver, surplus && styles.statusCardGood]}>
      <View style={styles.figures}>
        <Figure
          label="Income"
          value={formatBudgetMoney(incomePlanned, currency)}
          hint={incomeReceivedExtra > 0 ? `+${formatBudgetMoney(incomeReceivedExtra, currency)}` : undefined}
        />
        <Figure label="Budgeted" value={formatBudgetMoney(expensePlanned, currency)} />
        <Figure
          label={planLabel}
          value={formatBudgetMoney(Math.abs(leftoverPlanned), currency)}
          danger={deficit}
          good={surplus}
          emphasis
        />
      </View>
      <View style={styles.hudSpendBlock}>
        <View style={styles.hudSpendHead}>
          <Text
            style={[
              styles.hudSpendAmount,
              paceTone === 'red' && styles.figureDanger,
              paceTone === 'amber' && styles.figureWarn,
            ]}>
            {formatBudgetMoney(status.spent, currency)}
            <Text style={styles.hudSpendOf}> / {formatBudgetMoney(status.budget, currency)}</Text>
          </Text>
          <View style={styles.hudSpendMeta}>
            {pace ? <PacePip health={pace} /> : null}
            <Text
              style={[
                styles.hudSpendPct,
                paceTone === 'red' && styles.figureDanger,
                paceTone === 'amber' && styles.figureWarn,
              ]}>
              {spendPct}%
            </Text>
          </View>
        </View>
        <HudBar progress={spendProgress} tone={paceTone} />
      </View>
      <View style={styles.hudDivider} />
      <View style={styles.hudSink}>
        <Text style={styles.hudSinkLabel}>{leftoverLabelName}</Text>
        <Text style={[styles.hudSinkValue, unspent > 0 && styles.figureGood, unspent < 0 && styles.figureDanger]}>
          {formatBudgetMoney(unspent, currency)}
        </Text>
      </View>
      <View style={styles.hudSpread}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: !spreadPeriodical }}
          onPress={() => onSpreadChange(false)}
          style={[styles.hudSpreadChip, !spreadPeriodical && styles.hudSpreadChipOn]}>
          <Text style={[styles.hudSpreadLabel, !spreadPeriodical && styles.hudSpreadLabelOn]}>Due</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: spreadPeriodical }}
          onPress={() => onSpreadChange(true)}
          style={[styles.hudSpreadChip, spreadPeriodical && styles.hudSpreadChipOn]}>
          <Text style={[styles.hudSpreadLabel, spreadPeriodical && styles.hudSpreadLabelOn]}>Monthly</Text>
        </Pressable>
      </View>
    </View>
  );
}

function HudBar({ progress, tone }: { progress: number; tone?: BudgetPaceHealth['level'] | null }) {
  const pct = Math.min(100, Math.max(0, progress * 100));
  return (
    <View style={styles.hudTrack}>
      <View
        style={[
          styles.hudFill,
          tone === 'amber' && styles.hudFillWarn,
          tone === 'red' && styles.hudFillOver,
          { width: `${pct}%` },
        ]}
      />
    </View>
  );
}

function PacePip({ health }: { health: BudgetPaceHealth }) {
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={health.label}
      style={[
        styles.pacePip,
        health.level === 'green' && styles.pacePipGreen,
        health.level === 'amber' && styles.pacePipAmber,
        health.level === 'red' && styles.pacePipRed,
      ]}
    />
  );
}

function Figure({
  label,
  value,
  hint,
  danger,
  good,
  emphasis,
}: {
  label: string;
  value: string;
  hint?: string;
  danger?: boolean;
  good?: boolean;
  emphasis?: boolean;
}) {
  return (
    <View
      style={[
        styles.figure,
        emphasis && good && styles.figureEmphasisGood,
        emphasis && danger && styles.figureEmphasisDanger,
        emphasis && !good && !danger && styles.figureEmphasisMuted,
      ]}>
      <Text style={[styles.figureLabel, good && styles.figureLabelGood, danger && styles.figureLabelDanger]}>
        {label}
      </Text>
      <Text
        style={[styles.figureValue, danger && styles.figureDanger, good && styles.figureGood]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}>
        {value}
      </Text>
      {hint ? <Text style={styles.figureHint}>{hint}</Text> : null}
    </View>
  );
}

function LineGroup({
  title,
  groups,
  monthLines,
  monthStart,
  currency,
  canManage,
  canEnter,
  spreadPeriodical,
  onEdit,
  onAdd,
  onOpen,
}: {
  title: string;
  groups: BudgetLineGroup[];
  monthLines: FinanceBudgetLine[];
  monthStart: string;
  currency: string;
  canManage: boolean;
  canEnter: boolean;
  spreadPeriodical: boolean;
  onEdit: (line: FinanceBudgetLine) => void;
  onAdd: (line: FinanceBudgetLine) => void;
  onOpen: (line: FinanceBudgetLine) => void;
}) {
  if (groups.length === 0) return null;
  return (
    <View style={styles.groupSection}>
      <Text style={styles.groupTitle}>{title}</Text>
      <View style={styles.cardList}>
        {groups.map((group) => (
          <BudgetLineCard
            key={group.parent.id}
            line={group.parent}
            monthLines={monthLines}
            monthStart={monthStart}
            currency={currency}
            childCount={group.children.length}
            canManage={canManage}
            canEnter={canEnter}
            spreadPeriodical={spreadPeriodical}
            onEdit={() => onEdit(group.parent)}
            onAdd={() => onAdd(group.parent)}
            onOpen={() => onOpen(group.parent)}
          />
        ))}
      </View>
    </View>
  );
}

function categoryBillMode(line: FinanceBudgetLine, children: readonly FinanceBudgetLine[]): boolean {
  if (children.length === 0) return Boolean(line.isBill);
  const active = children.filter((child) => child.planned > 0 || child.spent > 0);
  const sample = active.length > 0 ? active : children;
  return sample.every((child) => child.isBill);
}

function BudgetLineCard({
  line,
  monthLines,
  monthStart,
  currency,
  childCount = 0,
  canManage,
  canEnter,
  spreadPeriodical,
  onEdit,
  onAdd,
  onOpen,
}: {
  line: FinanceBudgetLine;
  monthLines: FinanceBudgetLine[];
  monthStart: string;
  currency: string;
  childCount?: number;
  canManage: boolean;
  canEnter: boolean;
  spreadPeriodical: boolean;
  onEdit: () => void;
  onAdd: () => void;
  onOpen: () => void;
}) {
  const grouped = childCount > 0;
  const children = useMemo(() => (grouped ? childrenOf(monthLines, line.id) : []), [grouped, line.id, monthLines]);
  const rolled = useMemo(() => rollupLine(line, monthLines), [line, monthLines]);
  const status = spendStatus(rolled.planned, rolled.spent);
  const pace = useMemo(
    () =>
      budgetPaceHealth(
        {
          kind: line.kind,
          planned: rolled.planned,
          spent: rolled.spent,
          isBill: categoryBillMode(line, children),
          captureSurplus: line.captureSurplus,
        },
        { monthStart },
      ),
    [children, line.captureSurplus, line.isBill, line.kind, monthStart, rolled.planned, rolled.spent],
  );
  const capture = Boolean(line.captureSurplus);
  const expected = !grouped && variableBillExpected({ ...line, ...rolled });
  const schedule = grouped
    ? `${childCount} ${childCount === 1 ? 'subcategory' : 'subcategories'}`
    : line.repeatCycle
      ? repeatCycleLabel(line.repeatCycle)
      : line.cadence === 'monthly'
        ? ''
        : spreadPeriodical
          ? `${cadenceLabel(line.cadence)} · monthly`
          : `${cadenceLabel(line.cadence)} · ${cadenceDueLabel(line.cadence, line.anchorMonth)}`;
  return (
    <View style={styles.categoryCard}>
      <Pressable onPress={onOpen} accessibilityRole="button" style={styles.categoryCardTap}>
        <View style={styles.categoryCardHead}>
          <View style={styles.categoryCardTitleRow}>
            <Text style={styles.lineName}>{line.name}</Text>
            {pace ? <PacePip health={pace} /> : null}
          </View>
          {schedule ? <Text style={styles.lineMeta}>{schedule}</Text> : null}
        </View>
        <View style={styles.lineFigures}>
          <Figure
            label={
              capture ? 'Target' : line.kind === 'income' || expected ? 'Expected' : 'Budget'
            }
            value={`${expected ? '≈ ' : ''}${formatBudgetMoney(status.budget, currency)}`}
          />
          <Figure
            label={capture ? 'Allocated' : line.kind === 'income' ? 'Received' : 'Spent'}
            value={formatBudgetMoney(status.spent, currency)}
            good={(capture || line.kind === 'income') && status.spent > 0}
          />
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
                    ? 'Above'
                    : 'To go'
                  : status.over
                    ? 'Over by'
                    : 'Left'
            }
            value={formatBudgetMoney(status.over ? status.overBy : status.left, currency)}
            danger={!capture && line.kind === 'expense' && status.over}
            good={capture && status.over}
          />
        </View>
      </Pressable>
      {canEnter || canManage ? (
        <View style={styles.categoryActions}>
          {canEnter ? (
            <Pressable
              onPress={onAdd}
              accessibilityRole="button"
              accessibilityLabel={`Add to ${line.name}`}
              style={({ pressed }) => [styles.categoryActionPrimary, pressed && styles.categoryActionPressed]}>
              <Text style={styles.categoryActionPrimaryLabel}>Add</Text>
            </Pressable>
          ) : null}
          {canManage ? (
            <Pressable
              onPress={onEdit}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${line.name}`}
              style={({ pressed }) => [styles.categoryActionSecondary, pressed && styles.categoryActionPressed]}>
              <Text style={styles.categoryActionSecondaryLabel}>Edit</Text>
            </Pressable>
          ) : null}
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
                  {cadenceLabel(line.cadence)} · {formatBudgetMoney(line.planned, currency)}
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

function IgnoredSection({
  txns,
  currency,
  canEditTxn,
  onReclassifyTxn,
  onDeleteTxn,
}: {
  txns: FinanceBudgetTxn[];
  currency: string;
  canEditTxn: (id: string) => boolean;
  onReclassifyTxn: (txn: FinanceBudgetTxn) => void;
  onDeleteTxn: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  if (txns.length === 0) return null;
  return (
    <View style={styles.group}>
      <Pressable
        onPress={() => setOpen((value) => !value)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.periodicalHead}>
        <View style={styles.previewCopy}>
          <Text style={styles.groupTitle}>Ignored / transfers</Text>
          <Text style={styles.meta}>
            {open ? 'Hide' : 'Show'} {txns.length} {txns.length === 1 ? 'entry' : 'entries'}
          </Text>
        </View>
        <Text style={styles.chevron}>{open ? '▾' : '▸'}</Text>
      </Pressable>
      {open ? (
        <View style={styles.entries}>
          {txns.map((txn) => (
            <BudgetTxnRow
              key={txn.id}
              txn={txn}
              amount={formatBudgetMoney(txn.amount, currency)}
              canEdit={canEditTxn(txn.id)}
              onReclassify={() => onReclassifyTxn(txn)}
              onDelete={() => onDeleteTxn(txn.id)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function BudgetTxnRow({
  txn,
  amount,
  returnStyle,
  canEdit,
  onReclassify,
  onDelete,
}: {
  txn: FinanceBudgetTxn;
  amount: string;
  returnStyle?: boolean;
  canEdit: boolean;
  onReclassify: () => void;
  onDelete: () => void;
}) {
  return (
    <View style={styles.txnRow}>
      <Text style={styles.txnDate}>{formatTxnDate(txn.date)}</Text>
      <Text style={styles.txnDesc} numberOfLines={2}>
        {txn.description}
      </Text>
      <Text style={[styles.txnAmount, returnStyle ? styles.txnReturn : null]}>{amount}</Text>
      {canEdit ? (
        <View style={styles.txnActions}>
          <Pressable onPress={onReclassify} hitSlop={8} accessibilityRole="button" accessibilityLabel="Move category">
            <Text style={styles.edit}>Move</Text>
          </Pressable>
          <Pressable onPress={onDelete} hitSlop={8}>
            <Text style={styles.remove}>Remove</Text>
          </Pressable>
        </View>
      ) : null}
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
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 14,
    zIndex: 1,
  },
  statusCardOver: {
    borderColor: 'rgba(240, 113, 120, 0.45)',
  },
  statusCardGood: {
    borderColor: 'rgba(62, 207, 191, 0.4)',
  },
  figures: { flexDirection: 'row', gap: 8 },
  figure: {
    flex: 1,
    minWidth: 0,
    gap: 4,
    backgroundColor: colors.bgHover,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  figureEmphasisGood: {
    backgroundColor: colors.accentSoft,
    borderColor: 'rgba(62, 207, 191, 0.35)',
  },
  figureEmphasisDanger: {
    backgroundColor: colors.dangerBg,
    borderColor: 'rgba(240, 113, 120, 0.4)',
  },
  figureEmphasisMuted: {
    backgroundColor: colors.bgCard,
    borderColor: colors.border,
  },
  figureLabel: {
    color: colors.textDim,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  figureLabelGood: { color: colors.accent },
  figureLabelDanger: { color: colors.danger },
  figureValue: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  figureHint: { color: colors.accent, fontSize: 11, fontWeight: '700' },
  figureDanger: { color: colors.danger },
  figureWarn: { color: colors.warning },
  figureGood: { color: colors.accent },
  hudSpendBlock: { gap: 8 },
  hudSpendHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  hudSpendAmount: { color: colors.text, fontSize: 13, fontWeight: '800' },
  hudSpendOf: { color: colors.textMuted, fontWeight: '600' },
  hudSpendMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hudSpendPct: { color: colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 0.4 },
  hudTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.bgHover,
    overflow: 'hidden',
  },
  hudFill: {
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.accent,
  },
  hudFillWarn: {
    backgroundColor: colors.warning,
  },
  hudFillOver: {
    backgroundColor: colors.danger,
  },
  pacePip: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.textDim,
  },
  pacePipGreen: { backgroundColor: colors.accent },
  pacePipAmber: { backgroundColor: colors.warning },
  pacePipRed: { backgroundColor: colors.danger },
  categoryCardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hudDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  hudSink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  hudSinkLabel: {
    color: colors.textDim,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  hudSinkValue: { color: colors.text, fontSize: 14, fontWeight: '800', letterSpacing: -0.2 },
  hudSpread: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: colors.bgHover,
    borderRadius: radius.md,
    padding: 4,
  },
  hudSpreadChip: {
    flex: 1,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  hudSpreadChipOn: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hudSpreadLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
  hudSpreadLabelOn: { color: colors.text },
  meta: { color: colors.textMuted, fontSize: 13 },
  actionsHud: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 8,
  },
  actionsHudRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  addItemBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    paddingHorizontal: 14,
  },
  addItemBtnPressed: { opacity: 0.86 },
  addItemBtnLabel: { color: colors.bg, fontSize: 14, fontWeight: '800' },
  actionCue: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  actionCueBank: {
    backgroundColor: colors.accentSoft,
    borderColor: 'rgba(62, 207, 191, 0.35)',
  },
  actionCueCarry: {
    backgroundColor: colors.bgHover,
    borderColor: colors.border,
  },
  actionCuePressed: { opacity: 0.86 },
  actionCueDisabled: { opacity: 0.45 },
  actionCueLabel: { color: colors.text, fontSize: 14, fontWeight: '800', flex: 1, minWidth: 0 },
  actionCueLabelBank: { color: colors.accent },
  actionCueChevron: { color: colors.textMuted, fontSize: 18, fontWeight: '700' },
  moreMenuBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
  },
  moreMenuBtnOpen: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  moreMenuBtnPressed: { opacity: 0.86 },
  moreMenuBtnLabel: { color: colors.text, fontSize: 14, fontWeight: '800' },
  moreMenuBtnCaret: { color: colors.textMuted, fontSize: 12, fontWeight: '800', marginTop: 1 },
  moreList: { gap: 0 },
  moreRow: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  moreRowPressed: { opacity: 0.7 },
  moreRowLabel: { color: colors.text, fontSize: 16, fontWeight: '700' },
  moreRowDanger: { color: colors.danger },
  monthNav: { gap: 10 },
  monthHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  monthTitleBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  monthTitleBtnPressed: { opacity: 0.75 },
  monthTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  monthTitleChev: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  yearHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: space.sm,
  },
  yearBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  yearBtnPressed: { opacity: 0.75 },
  yearBtnLabel: { color: colors.accent, fontSize: 22, fontWeight: '700', lineHeight: 24 },
  yearTitle: { color: colors.text, fontSize: 22, fontWeight: '800' },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  monthTile: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 64,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    paddingHorizontal: 12,
    paddingVertical: 12,
    justifyContent: 'center',
    gap: 4,
  },
  monthTileSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  monthTilePressed: { opacity: 0.85 },
  monthTileLabel: { color: colors.text, fontSize: 15, fontWeight: '800' },
  monthTileLabelSelected: { color: colors.accent },
  monthTileSpend: {
    color: colors.textDim,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  monthTileSpendSelected: { color: colors.accent },
  monthBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  monthBtnLabel: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  groupSection: { gap: 10 },
  group: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 10,
  },
  groupTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  cardList: { gap: 10 },
  categoryCard: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 12,
  },
  categoryCardTap: { gap: 10 },
  categoryCardHead: { gap: 2 },
  lineName: { color: colors.text, fontSize: 16, fontWeight: '800' },
  lineFigures: { flexDirection: 'row', gap: 8 },
  lineMeta: { color: colors.textDim, fontSize: 12 },
  categoryActions: { flexDirection: 'row', gap: 8 },
  categoryActionPrimary: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    paddingHorizontal: 14,
  },
  categoryActionSecondary: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    paddingHorizontal: 14,
  },
  categoryActionPressed: { opacity: 0.86 },
  categoryActionPrimaryLabel: { color: colors.bg, fontSize: 14, fontWeight: '800' },
  categoryActionSecondaryLabel: { color: colors.text, fontSize: 14, fontWeight: '800' },
  subPickList: { gap: 0 },
  subPickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  subPickRowPressed: { opacity: 0.7 },
  subPickCopy: { flex: 1, minWidth: 0, gap: 2 },
  subPickLabel: { color: colors.text, fontSize: 16, fontWeight: '700' },
  subPickMeta: { color: colors.textDim, fontSize: 12, fontWeight: '600' },
  subPickFigures: { alignItems: 'flex-end', gap: 2, flexShrink: 0 },
  subPickTracking: { color: colors.text, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  subPickRemainder: { color: colors.textMuted, fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  subPickChevron: { color: colors.textMuted, fontSize: 18, fontWeight: '700' },
  edit: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  remove: { color: colors.danger, fontSize: 12, fontWeight: '700' },
  entries: { gap: 4 },
  txnRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 4 },
  txnDate: { color: colors.textDim, fontSize: 12, width: 64 },
  txnDesc: { color: colors.text, fontSize: 13, flex: 1, minWidth: 0, lineHeight: 18 },
  txnAmount: { color: colors.text, fontSize: 12, fontWeight: '700', flexShrink: 0 },
  txnReturn: { color: colors.accent },
  txnActions: { flexDirection: 'row', flexShrink: 0, gap: 10, alignItems: 'center' },
  periodicalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  chevron: { color: colors.textMuted, fontSize: 18, fontWeight: '700' },
  previewCopy: { flex: 1, minWidth: 0, gap: 8 },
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
