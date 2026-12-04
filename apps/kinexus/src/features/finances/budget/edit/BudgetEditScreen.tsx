import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { FinanceBudgetLine, MerchantRuleDraft } from '@kinexus/domain';

import { actionErrorMessage, type useFinancesSync } from '@/src/features/finances/use-finances-sync';
import { AppModal } from '@/src/features/shell/AppModal';
import { colors, radius, space } from '@/src/features/shell/theme';
import { confirmAction } from '@/src/lib/confirm';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { supabase } from '@/src/lib/supabase';

import { CategoryPicker, type PickerTarget } from '../setup/CategoryPicker';
import { IGNORE, money, PAY_CYCLE_LABELS, shopName, todayIso } from '../setup/setup-model';
import { Primary } from '../setup/wizard-ui';
import {
  budgetSummary,
  cloneLines,
  isDirty,
  leafExpenses,
  leftoverChoice,
  leftoverName,
  lineDiff,
  makeBill,
  monthly,
  newLine,
  pickerLines,
  SECTION_TITLES,
  spendAverages,
  spentThisMonth,
  topLevel,
  unbill,
  type EditSection,
} from './edit-model';
import {
  AmountsEditor,
  BillsEditor,
  CategoriesEditor,
  Hub,
  IncomeEditor,
  LeftoverEditor,
  ShopsEditor,
  type HubRow,
  type ShopFilter,
} from './EditSections';

type Finances = ReturnType<typeof useFinancesSync>;
type Lines = FinanceBudgetLine[];
type PickerState = { kind: 'bill' } | { kind: 'shop'; merchantKey: string };
type Toast = { label: string; undo: () => void };

function sameRule(a: MerchantRuleDraft, b: MerchantRuleDraft): boolean {
  return a.action === b.action && (a.lineId ?? null) === (b.lineId ?? null);
}

/** Blank names: new lines are dropped, existing ones keep their saved name. */
function tidy(original: readonly FinanceBudgetLine[], draft: Lines): Lines {
  const before = new Map(original.map((line) => [line.id, line]));
  return draft
    .filter((line) => line.name.trim() || before.has(line.id))
    .map((line) => (line.name.trim() ? { ...line, name: line.name.trim() } : { ...line, name: before.get(line.id)!.name }));
}

export function BudgetEditScreen({
  visible,
  finances,
  onClose,
  onRedoSetup,
}: {
  visible: boolean;
  finances: Finances;
  onClose: () => void;
  onRedoSetup: () => void;
}) {
  const { mode } = useExperienceMode();
  const desktop = mode === 'desktop';
  const insets = useSafeAreaInsets();
  const currency = finances.currency;
  const budget = finances.budget;

  const [section, setSection] = useState<EditSection>('hub');
  const [original, setOriginal] = useState<Lines>([]);
  const [draft, setDraft] = useState<Lines>([]);
  const [rules, setRules] = useState<MerchantRuleDraft[]>([]);
  const [rulesDraft, setRulesDraft] = useState<MerchantRuleDraft[]>([]);
  const [picker, setPicker] = useState<PickerState | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ShopFilter>('all');
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (!visible) {
      setSection('hub');
      setToast(null);
      setPicker(null);
    }
  }, [visible]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [section]);

  // Remembered shops.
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

  const saved = finances.lines;
  const txns = finances.txns;
  const averages = useMemo(() => spendAverages(saved, txns), [saved, txns]);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const txn of txns) if (txn.merchantKey) map.set(txn.merchantKey, (map.get(txn.merchantKey) ?? 0) + 1);
    return map;
  }, [txns]);

  const dirty =
    section === 'shops'
      ? rulesDraft.length !== rules.length || rulesDraft.some((rule) => !rules.some((r) => r.merchantKey === rule.merchantKey && sameRule(r, rule)))
      : section !== 'hub' && isDirty(original, draft);

  const open = useCallback(
    (next: EditSection) => {
      setSection(next);
      setOriginal(cloneLines(saved));
      setDraft(cloneLines(saved));
      setRulesDraft(rules.map((rule) => ({ ...rule })));
      setConfirmId(null);
      setFocusId(null);
      setQuery('');
      setFilter('all');
      setToast(null);
      setError(null);
    },
    [rules, saved],
  );

  const back = useCallback(async () => {
    if (section === 'hub') {
      onClose();
      return;
    }
    if (dirty && !(await confirmAction('Discard changes?'))) return;
    setSection('hub');
    setToast(null);
    setError(null);
  }, [dirty, onClose, section]);

  const withUndo = (label: string, change: () => void) => {
    const lines = draft;
    const ruleList = rulesDraft;
    change();
    setToast({
      label,
      undo: () => {
        setDraft(lines);
        setRulesDraft(ruleList);
      },
    });
  };

  const removeLine = (line: FinanceBudgetLine) => {
    withUndo(`${line.name || 'Item'} removed`, () =>
      setDraft((current) => current.filter((item) => item.id !== line.id && item.parentId !== line.id)),
    );
    setConfirmId(null);
  };

  const base = budget ? { householdId: budget.householdId, budgetId: budget.id } : null;

  const addLine = (input: { kind: 'income' | 'expense'; name: string; parentId?: string | null }, extra?: Partial<FinanceBudgetLine>) => {
    if (!base) return null;
    const line = { ...newLine({ householdId: base.householdId, budgetId: base.budgetId }, draft, input), ...extra };
    setDraft((current) => [...current, line]);
    return line;
  };

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (section === 'shops') {
        const before = new Map(rules.map((rule) => [rule.merchantKey, rule]));
        const after = new Set(rulesDraft.map((rule) => rule.merchantKey));
        await finances.saveMerchantRules({
          upserts: rulesDraft.filter((rule) => {
            const prior = before.get(rule.merchantKey);
            return !prior || !sameRule(prior, rule);
          }),
          deletes: rules.filter((rule) => !after.has(rule.merchantKey)).map((rule) => rule.merchantKey),
        });
        setRules(rulesDraft);
      } else {
        await finances.saveLineEdits(lineDiff(original, tidy(original, draft)));
      }
      setSection('hub');
      setToast(null);
    } catch (err) {
      setError(actionErrorMessage(err, 'Could not save'));
    } finally {
      setBusy(false);
    }
  }

  // Picker -------------------------------------------------------------------------

  const pickerTarget = (): PickerTarget | null => {
    if (!picker) return null;
    if (picker.kind === 'bill') return { title: 'Which category is the bill?', kind: 'expense' };
    const rule = rulesDraft.find((item) => item.merchantKey === picker.merchantKey);
    const line = rule?.lineId ? draft.find((item) => item.id === rule.lineId) : null;
    return {
      title: shopName({ merchantKey: picker.merchantKey, sample: picker.merchantKey }),
      kind: line?.kind ?? 'expense',
      suggestedId: rule?.lineId ?? null,
      allowIgnore: true,
    };
  };

  function onPicked(lineId: string) {
    const current = picker;
    setPicker(null);
    if (!current) return;
    if (lineId !== IGNORE) setRecent((list) => [lineId, ...list.filter((id) => id !== lineId)].slice(0, 6));
    if (current.kind === 'bill') {
      setDraft((lines) => lines.map((line) => (line.id === lineId ? makeBill(line) : line)));
      return;
    }
    setRulesDraft((list) =>
      list.map((rule) =>
        rule.merchantKey === current.merchantKey
          ? lineId === IGNORE
            ? { ...rule, action: 'ignore', lineId: null }
            : { ...rule, action: 'assign', lineId }
          : rule,
      ),
    );
  }

  function onCreate(name: string, parentId: string | null): string {
    const kind = pickerTarget()?.kind ?? 'expense';
    const line = addLine({ kind, name, parentId });
    if (!line) return '';
    // Shops only save rules, so a new category is written straight away.
    if (section === 'shops') void finances.saveLineEdits({ upserts: [line], deletes: [] }).catch((err) => setError(actionErrorMessage(err)));
    return line.id;
  }

  // Hub ----------------------------------------------------------------------------

  const hubRows = useMemo((): HubRow[] => {
    const income = topLevel(saved, 'income');
    const cats = topLevel(saved, 'expense');
    const subs = saved.filter((line) => line.kind === 'expense' && line.parentId).length;
    const bills = saved.filter((line) => line.isBill && !line.captureSurplus);
    const over = leafExpenses(saved).filter((line) => (averages.get(line.id) ?? 0) > monthly(line) * 1.1).length;
    const ignored = rules.filter((rule) => rule.action === 'ignore').length;
    return [
      {
        section: 'income',
        icon: '💰',
        title: 'Income',
        status: income.map((line) => `${line.name} · ${PAY_CYCLE_LABELS[line.repeatCycle ?? 'monthly'].toLowerCase()}`).join(' · ') || 'None yet',
      },
      { section: 'categories', icon: '🗂️', title: 'Categories', status: `${cats.length} categories · ${subs} subcategories` },
      { section: 'bills', icon: '🧾', title: 'Bills', status: `${bills.length} bills · ${bills.filter((line) => line.autoApply).length} direct debits` },
      {
        section: 'amounts',
        icon: '✏️',
        title: 'Amounts',
        status: over > 0 ? `${over} running over their amount` : `${money(budgetSummary(saved).spending, currency)} a month`,
        warn: over > 0,
      },
      { section: 'shops', icon: '🏪', title: 'Shops', status: `${rules.length} remembered · ${ignored} ignored` },
      { section: 'leftover', icon: '🐷', title: 'Leftover', status: leftoverChoice(saved) === 'savings' ? 'Savings & investments' : 'Buffer' },
    ];
  }, [averages, currency, rules, saved]);

  // Body ---------------------------------------------------------------------------

  const body = (() => {
    switch (section) {
      case 'hub':
        return <Hub lines={saved} currency={currency} rows={hubRows} onOpen={open} onRedo={onRedoSetup} />;
      case 'income':
        return (
          <IncomeEditor
            lines={draft}
            setLines={setDraft}
            currency={currency}
            onAdd={() => addLine({ kind: 'income', name: '' }, { repeatCycle: 'monthly', repeatAnchorDate: todayIso() })}
            onRemove={removeLine}
          />
        );
      case 'categories':
        return (
          <CategoriesEditor
            lines={draft}
            setLines={setDraft}
            currency={currency}
            focusId={focusId}
            confirmId={confirmId}
            spentFor={(id) => spentThisMonth(saved, txns, id)}
            onAdd={() => {
              const line = addLine({ kind: 'expense', name: '' });
              if (line) setFocusId(line.id);
            }}
            onAddSub={(parentId, name) => addLine({ kind: 'expense', name, parentId })}
            onRemove={(line) => {
              const existing = original.some((item) => item.id === line.id);
              if (existing && !line.parentId && spentThisMonth(saved, txns, line.id) > 0) setConfirmId(line.id);
              else removeLine(line);
            }}
            onConfirm={removeLine}
            onKeep={() => setConfirmId(null)}
          />
        );
      case 'bills':
        return (
          <BillsEditor
            lines={draft}
            setLines={setDraft}
            currency={currency}
            onAdd={() => setPicker({ kind: 'bill' })}
            onRemove={(line) =>
              withUndo(`${line.name} is no longer a bill`, () => setDraft((current) => current.map((item) => (item.id === line.id ? unbill(item) : item))))
            }
          />
        );
      case 'amounts':
        return <AmountsEditor lines={draft} setLines={setDraft} currency={currency} averages={averages} />;
      case 'shops':
        return (
          <ShopsEditor
            rules={rulesDraft}
            lines={draft}
            counts={counts}
            query={query}
            filter={filter}
            onQuery={setQuery}
            onFilter={setFilter}
            onPick={(merchantKey) => setPicker({ kind: 'shop', merchantKey })}
            onForget={(rule) =>
              withUndo(`${shopName({ merchantKey: rule.merchantKey, sample: rule.merchantKey })} forgotten`, () =>
                setRulesDraft((list) => list.filter((item) => item.merchantKey !== rule.merchantKey)),
              )
            }
          />
        );
      case 'leftover':
        return (
          <LeftoverEditor
            choice={leftoverChoice(draft)}
            onChoose={(choice) => {
              const capture = draft.find((line) => line.captureSurplus);
              if (capture) setDraft((lines) => lines.map((line) => (line.id === capture.id ? { ...line, name: leftoverName(choice) } : line)));
              else addLine({ kind: 'expense', name: leftoverName(choice) }, { captureSurplus: true });
            }}
          />
        );
    }
  })();

  const target = pickerTarget();

  const panel = (
    <View style={[e.panel, desktop ? e.panelDesktop : { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={e.top}>
        <Pressable onPress={() => void back()} hitSlop={8} style={e.iconBtn} accessibilityLabel={section === 'hub' ? 'Close' : 'Back'}>
          <Text style={e.iconLabel}>{section === 'hub' ? '✕' : '‹'}</Text>
        </Pressable>
        <Text style={e.stepLabel}>{section === 'hub' ? '' : SECTION_TITLES[section]}</Text>
        {dirty ? <Text style={e.unsaved}>Unsaved</Text> : <View style={e.iconBtn} />}
      </View>
      <ScrollView ref={scrollRef} style={e.body} contentContainerStyle={e.bodyContent} keyboardShouldPersistTaps="handled">
        {body}
        {error ? <Text style={e.error}>{error}</Text> : null}
      </ScrollView>
      {toast ? (
        <View style={[e.toast, section === 'hub' && { bottom: space.md }]}>
          <Text style={e.toastLabel} numberOfLines={1}>
            {toast.label}
          </Text>
          <Pressable
            onPress={() => {
              toast.undo();
              setToast(null);
            }}
            hitSlop={8}>
            <Text style={e.toastUndo}>Undo</Text>
          </Pressable>
        </View>
      ) : null}
      {section !== 'hub' ? (
        <View style={e.foot}>
          <Primary label="Save" onPress={() => void save()} disabled={!dirty} busy={busy} />
        </View>
      ) : null}
      {target ? (
        <CategoryPicker
          target={target}
          lines={pickerLines(draft)}
          recentIds={recent}
          onPick={onPicked}
          onCreate={onCreate}
          onClose={() => setPicker(null)}
        />
      ) : null}
    </View>
  );

  return (
    <AppModal visible={visible} transparent={desktop} animationType={desktop ? 'fade' : 'slide'} onRequestClose={() => void back()}>
      {desktop ? <View style={e.backdrop}>{panel}</View> : panel}
    </AppModal>
  );
}

const e = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: space.lg },
  panel: { flex: 1, backgroundColor: colors.bg, overflow: 'hidden' },
  panelDesktop: {
    flex: 0,
    width: '100%',
    maxWidth: 480,
    height: '100%',
    maxHeight: 880,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, paddingHorizontal: space.md },
  iconBtn: { width: 56, height: 36, justifyContent: 'center' },
  iconLabel: { color: colors.text, fontSize: 26, lineHeight: 30, fontWeight: '300' },
  stepLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  unsaved: { width: 56, textAlign: 'right', color: colors.warning, fontSize: 13, fontWeight: '700' },
  body: { flex: 1 },
  bodyContent: { padding: space.md, paddingBottom: space.xl },
  error: { color: colors.danger, marginTop: space.md, textAlign: 'center' },
  foot: { padding: space.md, paddingTop: space.sm },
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
