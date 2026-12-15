import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Json } from '@kinexus/db';
import { billLocation, parseBankStatement, type FinanceBudgetMerchantRule, type HistoryTxn } from '@kinexus/domain';

import { loadBankFeedHistory, pullBankFeedHistory, suggestBillCycles } from '@/src/features/finances/finance-api';
import { pickStatementText } from '@/src/features/finances/budget/statement-file';
import type { useBankFeed } from '@/src/features/finances/budget/use-bank-feed';
import { actionErrorMessage, type useFinancesSync } from '@/src/features/finances/use-finances-sync';
import { AppModal } from '@/src/features/shell/AppModal';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useHousehold } from '@/src/lib/household';
import { supabase } from '@/src/lib/supabase';

import { CategoryPicker, type PickerTarget } from './CategoryPicker';
import {
  activeCats,
  nextDueAfter,
  unconfirmedBills,
  answersKey,
  billsFromCategories,
  billsFromHistory,
  buildCats,
  buildSortView,
  IGNORE,
  initialSetupState,
  linePath,
  merchantRulesFor,
  money,
  newId,
  nextScreen,
  previousScreen,
  progressFill,
  resolveBills,
  restoreSetupState,
  screenGroup,
  screenOrder,
  SETUP_GROUPS,
  setupDrafts,
  mergeHistory,
  shopName,
  sortPercent,
  suggestAmounts,
  todayIso,
  wizardLines,
  type SetupCat,
  type SetupScreen,
  type SetupSource,
  type SetupState,
} from './setup-model';
import { AppliesScreen, CategoriesScreen, HomeScreen, HouseholdScreen, PayScreen, WelcomeScreen } from './SetupBasics';
import {
  AmountsScreen,
  BillsScreen,
  ConnectScreen,
  CsvScreen,
  FinishedScreen,
  LeftoverScreen,
  LoadingScreen,
  SourceScreen,
  SummaryScreen,
} from './SetupFinish';
import { SortScreen, type PickRequest } from './SortScreen';
import { Primary } from './wizard-ui';

type Finances = ReturnType<typeof useFinancesSync>;
type BankFeedApi = ReturnType<typeof useBankFeed>;

type PickerState =
  | { kind: 'shop'; shopId: string }
  | { kind: 'txn'; shopId: string; txnId: string }
  | { kind: 'bill'; billId: string };

type Toast = { label: string; undo: SetupState };

const SCREENS = new Set<string>(screenOrder('bank').concat(screenOrder('csv')));

/** Keep ticks, ids and user-added categories when the answers change and the list is rebuilt. */
function mergeCats(old: readonly SetupCat[], built: SetupCat[]): SetupCat[] {
  if (old.length === 0) return built;
  const key = (cat: SetupCat, cats: readonly SetupCat[]) => {
    const parent = cat.parentId ? cats.find((item) => item.id === cat.parentId) : null;
    return `${parent?.name.toLowerCase() ?? ''}/${cat.name.toLowerCase()}`;
  };
  const oldByKey = new Map(old.map((cat) => [key(cat, old), cat]));
  const idMap = new Map<string, string>();
  const merged = built.map((cat) => {
    const prior = oldByKey.get(key(cat, built));
    if (!prior) return cat;
    idMap.set(cat.id, prior.id);
    return { ...cat, id: prior.id, on: prior.on };
  });
  const fixed = merged.map((cat) => (cat.parentId && idMap.has(cat.parentId) ? { ...cat, parentId: idMap.get(cat.parentId)! } : cat));
  const keys = new Set(fixed.map((cat) => key(cat, fixed)));
  const extras = old.filter((cat) => !keys.has(key(cat, old)) && !buildCatsStandardNames.has(cat.name.toLowerCase()));
  return [...fixed, ...extras.filter((cat) => !cat.parentId || fixed.some((item) => item.id === cat.parentId) || extras.some((item) => item.id === cat.parentId))];
}

/** Names the standard list can produce; unticked-by-answers ones drop out instead of lingering. */
const buildCatsStandardNames = new Set(
  buildCats({
    household: 'couple',
    kids: 1,
    housing: 'mortgage',
    spends: ['car', 'pets', 'health', 'gym', 'streaming', 'phone', 'kids', 'eating', 'transport', 'work'],
  })
    .concat(buildCats({ household: 'solo', kids: 0, housing: 'rent', spends: [] }))
    .map((cat) => cat.name.toLowerCase()),
);

/** `prefix` keeps ids (and the account) apart when several statements are added. */
function statementTxns(text: string, prefix = 'csv'): { txns: HistoryTxn[]; from: string; to: string } {
  const parsed = parseBankStatement(text);
  const txns = parsed.transactions.map((txn, index) => ({
    id: `${prefix}-${index}`,
    date: txn.date,
    description: txn.description,
    merchantKey: txn.merchantKey,
    amount: txn.amount,
    accountId: prefix,
  }));
  const dates = txns.map((txn) => txn.date).sort();
  return { txns, from: parsed.dateFrom ?? dates[0] ?? todayIso(), to: parsed.dateTo ?? dates[dates.length - 1] ?? todayIso() };
}

export function BudgetSetupWizard({
  visible,
  finances,
  bankFeed,
  seed,
  onClose,
  finishLabel = 'Go to budget',
  onFinished,
}: {
  visible: boolean;
  finances: Finances;
  bankFeed: BankFeedApi;
  /** Start from this state at the first screen (Redo setup) instead of resuming. */
  seed?: SetupState | null;
  onClose: () => void;
  /** Last button. The onboarding wizard uses "Continue" to move to its next step. */
  finishLabel?: string;
  /** Runs instead of onClose when the finished screen's button is pressed. */
  onFinished?: () => void;
}) {
  const { mode } = useExperienceMode();
  const desktop = mode === 'desktop';
  const insets = useSafeAreaInsets();
  const { activeHousehold } = useHousehold();
  const householdId = activeHousehold?.id ?? null;
  // Usual billing cycles depend on where the household is (Australia/Perth → WA).
  const location = useMemo(
    () =>
      billLocation({
        country: activeHousehold?.country,
        timezone: activeHousehold?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
    [activeHousehold?.country, activeHousehold?.timezone],
  );
  const currency = finances.currency;
  const budget = finances.budget;

  const [state, setState] = useState<SetupState>(() => initialSetupState());
  const [screen, setScreen] = useState<SetupScreen>('welcome');
  const [opened, setOpened] = useState(false);
  const [txns, setTxns] = useState<HistoryTxn[] | null>(null);
  const [rules, setRules] = useState<Pick<FinanceBudgetMerchantRule, 'merchantKey' | 'action' | 'lineId'>[]>([]);
  const [picker, setPicker] = useState<PickerState | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const [loadCount, setLoadCount] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const pulling = useRef(false);

  const update = useCallback((fn: (current: SetupState) => SetupState) => setState(fn), []);

  // Open: resume from the saved step and answers.
  useEffect(() => {
    if (!visible) {
      setOpened(false);
      return;
    }
    if (opened || !budget) return;
    finishing.current = false;
    const restored = seed ?? restoreSetupState(budget.setupState);
    const step = !seed && budget.setupStep && SCREENS.has(budget.setupStep) ? (budget.setupStep as SetupScreen) : 'welcome';
    setState(restored);
    setScreen(step);
    setTxns(restored.source === 'csv' ? restored.csvTxns : null);
    setError(null);
    setOpened(true);
  }, [budget, opened, seed, visible]);

  // Save progress (debounced) so closing or the bank redirect never loses work.
  // A ref, so a budget refetch (new function identity) doesn't re-save over a finished setup.
  const saveRef = useRef(finances.saveSetupProgress);
  saveRef.current = finances.saveSetupProgress;
  const saveProgress = useCallback((step: string | null, value: Json) => saveRef.current(step, value), []);
  const finishing = useRef(false);
  useEffect(() => {
    if (!visible || !opened || screen === 'finished' || finishing.current) return;
    const timer = setTimeout(() => {
      if (finishing.current) return;
      void saveProgress(screen, state as unknown as Json).catch(() => undefined);
    }, 600);
    return () => clearTimeout(timer);
  }, [opened, saveProgress, screen, state, visible]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [screen]);

  // Shop rules saved earlier (from a previous setup or the inbox).
  useEffect(() => {
    if (!visible || !budget || !supabase) return;
    let cancelled = false;
    void supabase
      .from('finance_budget_merchant_rules')
      .select('merchant_key, action, line_id')
      .eq('budget_id', budget.id)
      .then(({ data }) => {
        if (cancelled || !data) return;
        setRules(data.map((row) => ({ merchantKey: row.merchant_key, action: row.action, lineId: row.line_id })));
      });
    return () => {
      cancelled = true;
    };
  }, [budget, visible]);

  // Bank history comes back from the database when resuming past the loading step.
  useEffect(() => {
    if (!opened || txns || !householdId || state.source !== 'bank' || !state.history) return;
    if (screenGroup(screen) < 2) return;
    let cancelled = false;
    void loadBankFeedHistory({ householdId, ...state.history })
      .then((rows) => {
        if (!cancelled) setTxns(rows);
      })
      .catch((err) => {
        if (!cancelled) setError(actionErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [householdId, opened, screen, state.history, state.source, txns]);

  // Bills the cycle table couldn't place (outside Australia, unknown type): ask AI once.
  const askedCycles = useRef(new Set<string>());
  useEffect(() => {
    if (screen !== 'bills' || !householdId) return;
    const pending = state.bills.filter((bill) => bill.cycleGuess?.source === 'none' && !askedCycles.current.has(bill.id));
    if (pending.length === 0) return;
    for (const bill of pending) askedCycles.current.add(bill.id);
    const place = [location.region, location.country ?? activeHousehold?.country].filter(Boolean).join(', ');
    if (!place) return;
    void suggestBillCycles({ householdId, location: place, bills: pending.map((bill) => ({ key: bill.id, name: bill.name })) })
      .then((answers) => {
        if (answers.length === 0) return;
        const byId = new Map(answers.map((answer) => [answer.key, answer.cadence]));
        update((current) => ({
          ...current,
          bills: current.bills.map((bill) => {
            const cadence = byId.get(bill.id);
            // Only fill bills still waiting on a guess; never override what the user picked.
            if (!cadence || bill.cycleGuess?.source !== 'none') return bill;
            return {
              ...bill,
              cadence,
              cycleGuess: { source: 'ai', region: null },
              ...(bill.lastDate ? { nextDue: nextDueAfter(bill.lastDate, cadence) } : {}),
            };
          }),
        }));
      })
      .catch(() => undefined);
  }, [activeHousehold?.country, householdId, location, screen, state.bills, update]);

  const lines = useMemo(() => wizardLines(state), [state]);
  // Bank setup learns from the feed plus any old-account statements.
  const history = useMemo(
    () => (txns && state.source === 'bank' ? mergeHistory(txns, state.extraTxns, state.history) : txns),
    [state.extraTxns, state.history, state.source, txns],
  );
  const view = useMemo(
    () => (history ? buildSortView(history, lines, rules, state.assign, location) : null),
    [history, lines, location, rules, state.assign],
  );
  const percent = view ? sortPercent(view) : 0;
  const averages = useMemo(() => suggestAmounts(state, history, view).averages, [history, state, view]);
  const [statementBusy, setStatementBusy] = useState(false);
  const [statementNote, setStatementNote] = useState<string | null>(null);
  const feedActive = bankFeed.feeds.some((feed) => feed.status === 'active');

  const go = useCallback((next: SetupScreen | null) => {
    if (next) setScreen(next);
  }, []);

  const pullHistory = useCallback(async () => {
    if (!householdId || pulling.current) return;
    pulling.current = true;
    setLoadError(null);
    setLoadCount(null);
    try {
      const range = await pullBankFeedHistory({ householdId, months: state.historyMonths });
      const rows = await loadBankFeedHistory({ householdId, from: range.from, to: range.to });
      setTxns(rows);
      setLoadCount(rows.length);
      setState((current) => ({ ...current, history: { from: range.from, to: range.to }, billsBuilt: false }));
      setTimeout(() => setScreen('sort'), 900);
    } catch (err) {
      setLoadError(actionErrorMessage(err, 'Could not reach your bank'));
    } finally {
      pulling.current = false;
    }
  }, [householdId, state.historyMonths]);

  useEffect(() => {
    if (visible && opened && screen === 'loading' && state.source === 'bank' && loadCount === null && !loadError) {
      void pullHistory();
    }
  }, [loadCount, loadError, opened, pullHistory, screen, state.source, visible]);

  function showToast(label: string, undo: SetupState) {
    setToast({ label, undo });
  }
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  function remember(lineId: string) {
    if (lineId === IGNORE) return;
    setRecent((current) => [lineId, ...current.filter((id) => id !== lineId)].slice(0, 3));
  }

  function assignShop(shopId: string, target: string) {
    const before = state;
    update((current) => ({ ...current, assign: { ...current.assign, [shopId]: target } }));
    remember(target);
    const shop = view?.shops.find((item) => item.id === shopId);
    const where = target === IGNORE ? 'Ignored' : linePath(lines, target);
    showToast(`${shop ? shopName(shop) : 'Shop'} → ${where}`, before);
  }

  function enterBills(base: SetupState): SetupState {
    if (base.billsBuilt) return base;
    const bills = view && base.source !== 'manual' ? billsFromHistory(view, wizardLines(base)) : billsFromCategories(base.cats, todayIso());
    return { ...base, bills, billsBuilt: true };
  }

  async function chooseCsv() {
    setCsvError(null);
    setCsvBusy(true);
    try {
      const text = await pickStatementText();
      if (!text) return;
      const parsed = statementTxns(text);
      if (parsed.txns.length === 0) {
        setCsvError('No transactions found in that file');
        return;
      }
      setTxns(parsed.txns);
      update((current) => ({
        ...current,
        csvTxns: parsed.txns,
        history: { from: parsed.from, to: parsed.to },
        billsBuilt: false,
      }));
      setScreen('sort');
    } catch (err) {
      setCsvError(actionErrorMessage(err, 'Could not read that file'));
    } finally {
      setCsvBusy(false);
    }
  }

  async function addStatement() {
    setStatementNote(null);
    setStatementBusy(true);
    try {
      const text = await pickStatementText();
      if (!text) return;
      const prefix = `old-${Date.now().toString(36)}`;
      const parsed = statementTxns(text, prefix);
      const added = mergeHistory([], parsed.txns, state.history).length;
      if (added === 0) {
        setStatementNote(parsed.txns.length === 0 ? 'No transactions found in that file' : 'No transactions in your history window');
        return;
      }
      update((current) => ({ ...current, extraTxns: [...(current.extraTxns ?? []), ...parsed.txns], billsBuilt: false }));
      setStatementNote(`+${added} transactions`);
    } catch (err) {
      setStatementNote(actionErrorMessage(err, 'Could not read that file'));
    } finally {
      setStatementBusy(false);
    }
  }

  function pickSource(source: SetupSource) {
    const switching = state.source !== source;
    update((current) => ({
      ...current,
      source,
      ...(switching
        ? { history: null, csvTxns: null, extraTxns: null, assign: {}, txnAssign: {}, billsBuilt: false, bills: [] }
        : {}),
    }));
    if (switching) {
      setTxns(null);
      setLoadCount(null);
      setLoadError(null);
    }
    if (source === 'manual') {
      update((current) => enterBills(current));
      setScreen('bills');
      return;
    }
    setScreen(source === 'bank' ? 'connect' : 'csv');
  }

  async function connectBank() {
    if (!budget) return;
    setError(null);
    if (feedActive) {
      setLoadCount(null);
      setLoadError(null);
      setScreen('loading');
      return;
    }
    setBusy(true);
    try {
      await saveProgress('loading', state as unknown as Json);
      await bankFeed.connect(budget.id, state.trackingStart);
    } catch (err) {
      setError(actionErrorMessage(err, 'Could not start the bank connection'));
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    setError(null);
    setBusy(true);
    finishing.current = true;
    try {
      await finances.completeGuidedSetup({
        drafts: setupDrafts(state),
        rules: view ? merchantRulesFor(view) : [],
        trackingStartDate: state.trackingStart,
      });
      setScreen('finished');
    } catch (err) {
      finishing.current = false;
      setError(actionErrorMessage(err, 'Could not save your budget'));
    } finally {
      setBusy(false);
    }
  }

  function next() {
    setError(null);
    switch (screen) {
      case 'pay':
        update((current) => {
          const key = answersKey(current.answers);
          if (key === current.catsFor && current.cats.length > 0) return current;
          return { ...current, cats: mergeCats(current.cats, buildCats(current.answers)), catsFor: key };
        });
        setScreen('categories');
        return;
      case 'connect':
        void connectBank();
        return;
      case 'sort':
        update((current) => enterBills(current));
        setScreen('bills');
        return;
      case 'bills':
        update((current) => {
          const resolved = resolveBills(current);
          return {
            ...resolved,
            ...suggestAmounts(resolved, history, history ? buildSortView(history, wizardLines(resolved), rules, resolved.assign, location) : null),
            amountsBuilt: true,
          };
        });
        setScreen('amounts');
        return;
      case 'summary':
        void finish();
        return;
      case 'finished':
        (onFinished ?? onClose)();
        return;
      default:
        go(nextScreen(screen, state.source));
    }
  }

  function back() {
    setError(null);
    const previous = previousScreen(screen, state.source);
    if (!previous || screen === 'finished') {
      onClose();
      return;
    }
    setScreen(previous);
  }

  function pickerTarget(): PickerTarget | null {
    if (!picker) return null;
    if (picker.kind === 'bill') {
      const bill = state.bills.find((item) => item.id === picker.billId);
      return { title: bill?.name || 'Bill', kind: 'expense', suggestedId: bill?.lineId ?? null };
    }
    const sort = view?.sorts.find((item) => item.shop.id === picker.shopId);
    if (!sort) return null;
    const moneyIn = sort.shop.direction === 'in';
    const kind = moneyIn ? 'income' : 'expense';
    if (picker.kind === 'txn') {
      const txn = sort.shop.txns.find((item) => item.id === picker.txnId);
      return {
        title: shopName(sort.shop),
        amount: txn ? `${txn.date} · ${money(Math.abs(txn.amount), currency, true)}` : undefined,
        suggestedId: view?.target.get(sort.shop.id) ?? sort.lineId,
        kind,
        allowIgnore: true,
        allowRefund: moneyIn,
      };
    }
    return {
      title: shopName(sort.shop),
      amount: `${sort.shop.count} transactions · ${money(sort.shop.total, currency)}`,
      suggestedId: sort.lineId,
      kind,
      allowIgnore: true,
      allowRefund: moneyIn,
    };
  }

  function onPicked(lineId: string) {
    const current = picker;
    setPicker(null);
    if (!current) return;
    if (current.kind === 'bill') {
      update((s) => ({ ...s, bills: s.bills.map((bill) => (bill.id === current.billId ? { ...bill, lineId } : bill)) }));
      remember(lineId);
      return;
    }
    if (current.kind === 'shop') {
      assignShop(current.shopId, lineId);
      return;
    }
    const before = state;
    update((s) => ({ ...s, txnAssign: { ...s.txnAssign, [current.txnId]: lineId } }));
    remember(lineId);
    showToast(lineId === IGNORE ? 'Transaction ignored' : `Transaction → ${linePath(lines, lineId)}`, before);
  }

  function onCreate(name: string, parentId: string | null): string {
    const target = pickerTarget();
    const id = newId();
    // A new subcategory is always spending (a refund target when the money came in).
    if (target?.kind === 'income' && !parentId) {
      update((s) => ({ ...s, payers: [...s.payers, { id, name, cycle: 'monthly', nextPay: todayIso(), amount: '' }] }));
    } else {
      update((s) => ({ ...s, cats: [...s.cats, { id, name, parentId, on: true }] }));
    }
    return id;
  }

  const target = pickerTarget();
  const group = screenGroup(screen);
  const showProgress = group >= 0 && group <= 4;
  const fills = showProgress ? progressFill(screen, state.source, percent) : [];
  const queueLeft = view ? view.sorts.filter((sort) => !view.target.get(sort.shop.id)).length : 0;
  const activeCount = activeCats(state.cats).filter((cat) => !cat.parentId && !cat.captureSurplus).length;

  const footer: { label: string; disabled?: boolean } | null = (() => {
    switch (screen) {
      case 'welcome':
        return { label: 'Get started' };
      case 'categories':
        return { label: `Use ${activeCount} categories`, disabled: activeCount === 0 };
      case 'source':
      case 'loading':
      case 'csv':
        return null;
      case 'connect':
        return { label: feedActive ? 'Pull transactions' : 'Connect securely' };
      case 'sort':
        return { label: queueLeft > 0 ? `Continue · ${queueLeft} left` : 'Continue', disabled: !view };
      case 'bills': {
        const ask = unconfirmedBills(state.bills);
        return ask > 0 ? { label: `Confirm how often · ${ask} left`, disabled: true } : { label: 'Next' };
      }
      case 'summary':
        return { label: 'Finish' };
      case 'finished':
        return { label: finishLabel };
      default:
        return { label: 'Next' };
    }
  })();

  const body = (() => {
    switch (screen) {
      case 'welcome':
        return <WelcomeScreen />;
      case 'household':
        return <HouseholdScreen state={state} update={update} />;
      case 'home':
        return <HomeScreen state={state} update={update} />;
      case 'applies':
        return <AppliesScreen state={state} update={update} />;
      case 'pay':
        return <PayScreen state={state} update={update} />;
      case 'categories':
        return <CategoriesScreen state={state} update={update} />;
      case 'source':
        return <SourceScreen onPick={pickSource} />;
      case 'connect':
        return (
          <ConnectScreen
            state={state}
            update={update}
            accounts={bankFeed.accounts}
            onToggleAccount={(account) => void bankFeed.setAccountEnabled(account.id, !account.enabled).catch(() => undefined)}
          />
        );
      case 'loading':
        return <LoadingScreen count={loadCount} error={loadError} onRetry={() => void pullHistory()} />;
      case 'csv':
        return <CsvScreen busy={csvBusy} error={csvError} onPick={() => void chooseCsv()} />;
      case 'sort':
        return view ? (
          <SortScreen
            view={view}
            lines={lines}
            percent={percent}
            txnAssign={state.txnAssign}
            currency={currency}
            onAssign={assignShop}
            onAddStatement={state.source === 'bank' ? () => void addStatement() : undefined}
            statementBusy={statementBusy}
            statementNote={statementNote}
            onPick={(request: PickRequest) =>
              setPicker('txnId' in request ? { kind: 'txn', shopId: request.shopId, txnId: request.txnId } : { kind: 'shop', shopId: request.shopId })
            }
          />
        ) : (
          <LoadingScreen count={null} error={null} onRetry={() => undefined} />
        );
      case 'bills':
        return (
          <BillsScreen
            state={state}
            update={update}
            lines={lines}
            feed={state.source === 'bank'}
            onPickLine={(billId) => setPicker({ kind: 'bill', billId })}
            onRemove={(bill) => {
              const before = state;
              update((s) => ({ ...s, bills: s.bills.filter((item) => item.id !== bill.id) }));
              showToast(`${bill.name || 'Bill'} removed`, before);
            }}
            onAdd={() =>
              update((s) => ({
                ...s,
                bills: [
                  ...s.bills,
                  { id: newId(), name: '', amount: '', cadence: 'monthly', nextDue: todayIso(), varies: false, directDebit: true, lineId: null },
                ],
              }))
            }
          />
        );
      case 'amounts':
        return <AmountsScreen state={state} update={update} averages={averages} currency={currency} />;
      case 'leftover':
        return <LeftoverScreen state={state} update={update} />;
      case 'summary':
        return <SummaryScreen state={state} currency={currency} />;
      case 'finished':
        return <FinishedScreen />;
    }
  })();

  const panel = (
    <View style={[w.panel, desktop ? w.panelDesktop : { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={w.top}>
        <View style={w.topRow}>
          <Pressable onPress={back} hitSlop={8} style={w.iconBtn} accessibilityLabel="Back">
            <Text style={w.iconLabel}>‹</Text>
          </Pressable>
          <Text style={w.stepLabel}>{showProgress ? SETUP_GROUPS[group] : ''}</Text>
          {screen === 'finished' ? (
            <View style={w.iconBtn} />
          ) : (
            <Pressable onPress={onClose} hitSlop={8} style={w.later} accessibilityLabel="Finish later">
              <Text style={w.laterLabel}>{screen === 'welcome' ? '✕' : 'Finish later'}</Text>
            </Pressable>
          )}
        </View>
        {showProgress ? (
          <View style={w.bars}>
            {fills.map((fill, index) => (
              <View key={SETUP_GROUPS[index]} style={w.barTrack}>
                <View style={[w.barFill, { width: `${Math.round(fill * 100)}%` }]} />
              </View>
            ))}
          </View>
        ) : null}
      </View>
      <ScrollView ref={scrollRef} style={w.body} contentContainerStyle={w.bodyContent} keyboardShouldPersistTaps="handled">
        {body}
        {error ? <Text style={w.error}>{error}</Text> : null}
      </ScrollView>
      {toast ? (
        <View style={w.toast}>
          <Text style={w.toastLabel} numberOfLines={1}>
            {toast.label}
          </Text>
          <Pressable
            onPress={() => {
              setState(toast.undo);
              setToast(null);
            }}
            hitSlop={8}>
            <Text style={w.toastUndo}>Undo</Text>
          </Pressable>
        </View>
      ) : null}
      {footer ? (
        <View style={[w.foot, screen === 'sort' && w.footLined]}>
          <Primary label={footer.label} onPress={next} disabled={footer.disabled} busy={busy} />
        </View>
      ) : null}
      {target ? (
        <CategoryPicker
          target={target}
          lines={lines}
          recentIds={recent}
          onPick={onPicked}
          onCreate={onCreate}
          onClose={() => setPicker(null)}
        />
      ) : null}
    </View>
  );

  return (
    <AppModal visible={visible} transparent={desktop} animationType={desktop ? 'fade' : 'slide'} onRequestClose={onClose}>
      {desktop ? <View style={w.backdrop}>{panel}</View> : panel}
    </AppModal>
  );
}

const w = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: space.lg },
  panel: { flex: 1, backgroundColor: colors.bg, overflow: 'hidden' },
  panelDesktop: {
    // Grow to fill the backdrop (a % height doesn't resolve in a flex parent on web).
    flex: 1,
    width: '100%',
    maxWidth: 480,
    maxHeight: 880,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  top: { paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.sm, gap: space.sm },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  iconLabel: { color: colors.text, fontSize: 30, lineHeight: 32, fontWeight: '300' },
  stepLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  later: { minWidth: 36, height: 36, alignItems: 'flex-end', justifyContent: 'center' },
  laterLabel: { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  bars: { flexDirection: 'row', gap: 4 },
  barTrack: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.bgHover, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: colors.accent, borderRadius: 2 },
  body: { flex: 1 },
  bodyContent: { padding: space.md, paddingTop: space.md, paddingBottom: space.xl },
  error: { color: colors.danger, marginTop: space.md, textAlign: 'center' },
  foot: { padding: space.md, paddingTop: space.sm },
  footLined: { borderTopWidth: 1, borderTopColor: colors.border },
  toast: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: 90,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.bgHover,
    borderWidth: 1,
    borderColor: colors.border,
    zIndex: 10,
  },
  toastLabel: { color: colors.text, fontSize: 14, flex: 1 },
  toastUndo: { color: colors.accent, fontSize: 14, fontWeight: '800' },
});

