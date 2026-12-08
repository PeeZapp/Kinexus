import { useEffect, useMemo, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';

import {
  ASSET_KINDS,
  BUDGET_CADENCES,
  COLLECTIBLE_KINDS,
  LIABILITY_KINDS,
  MONTH_SHORT_NAMES,
  accountKindLabel,
  calendarMonthNumber,
  cadenceAmountLabel,
  cadenceDueLabel,
  cadenceLabel,
  collectibleCatalogHint,
  collectibleConditionLabel,
  collectibleKindLabel,
  collectibleSearchPlaceholder,
  collectibleSourceLabel,
  convertMetalCostPerUnit,
  convertMetalWeight,
  eligibleParentLines,
  evalMoneyExpression,
  formatHolderId,
  formatMoney,
  holderIdKind,
  holderIdLabel,
  linePathName,
  monthStartIso,
  REPEAT_CYCLES,
  repeatCycleLabel,
  sundryIncomeLine,
  SUNDRY_INCOME_NAME,
  METAL_KINDS,
  METAL_UNITS,
  metalKindLabel,
  metalUnitLabel,
  metalUnitLongLabel,
  moneyExpressionHasOp,
  parseMetalWeight,
  parseMoney,
  parseShareImport,
  pickCollectibleValue,
  sourceForKind,
  type CollectibleCondition,
  type CollectibleKind,
  type CollectibleSearchHit,
  type FinanceAccount,
  type FinanceAccountKind,
  type FinanceBudgetLine,
  type FinanceBudgetLineCadence,
  type FinanceBudgetLineKind,
  type FinanceCollectible,
  type FinanceCryptoHolding,
  type FinanceMetalHolding,
  type MetalKind,
  type MetalUnit,
  type FinanceShareHolding,
  type FinanceSharePortfolio,
  type RepeatCycle,
  type ShareImportResult,
  type StatementAssignment,
} from '@kinexus/domain';

import { BudgetCategoryTreePicker } from '@/src/features/finances/budget/BudgetCategoryTreePicker';
import { OptionTiles } from '@/src/features/household/option-tiles';
import { Btn, Field, Pill } from '@/src/features/household/ui';
import { Sheet } from '@/src/features/meals/meals-kit';
import type { AccountDraft, BudgetEntryDraft, BudgetLineDraft, CollectibleDraft, CryptoHoldingDraft, HoldingDraft, MetalHoldingDraft, PortfolioDraft } from '@/src/features/finances/use-finances-sync';
import { lookupCollectibleCatalog, searchCollectibleCatalog } from '@/src/features/finances/finance-api';
import { colors, radius, space } from '@/src/features/shell/theme';

export function AccountSheet({
  visible,
  account,
  onClose,
  onSave,
  onDelete,
  onOpenBankFeed,
  busy,
  error,
  readOnly,
}: {
  visible: boolean;
  account: FinanceAccount | null;
  onClose: () => void;
  onSave: (draft: AccountDraft) => Promise<void>;
  onDelete?: () => Promise<void>;
  /** Opens the Assets bank-feed sheet so savings can sync onto the books. */
  onOpenBankFeed?: () => void;
  busy?: boolean;
  error?: string | null;
  readOnly?: boolean;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<FinanceAccountKind>('bank');
  const [institution, setInstitution] = useState('');
  const [value, setValue] = useState('');
  const [notes, setNotes] = useState('');
  const showBankFeedLink = Boolean(onOpenBankFeed) && (kind === 'bank' || kind === 'cash' || kind === 'credit');

  useEffect(() => {
    if (!visible) return;
    setName(account?.name ?? '');
    setKind(account?.kind ?? 'bank');
    setInstitution(account?.institution ?? '');
    setValue(account ? String(account.value) : '');
    setNotes(account?.notes ?? '');
  }, [account, visible]);

  return (
    <Sheet visible={visible} title={account ? 'Edit account' : 'Add account'} onClose={onClose}>
      <View style={styles.stack}>
        <Field label="Name" value={name} onChangeText={setName} placeholder="Offset saver" autoCapitalize="words" editable={!readOnly} />
        <OptionTiles
          label="What you own"
          rows={ASSET_KINDS.map((item) => ({
            key: item,
            label: accountKindLabel(item),
            active: kind === item,
            disabled: readOnly,
            onPress: readOnly ? undefined : () => setKind(item),
          }))}
        />
        <OptionTiles
          label="What you owe"
          rows={LIABILITY_KINDS.map((item) => ({
            key: item,
            label: accountKindLabel(item),
            active: kind === item,
            disabled: readOnly,
            onPress: readOnly ? undefined : () => setKind(item),
          }))}
        />
        <Field label="Institution" value={institution} onChangeText={setInstitution} placeholder="Optional bank or lender" editable={!readOnly} />
        <Field
          label="Current value"
          value={value}
          onChangeText={setValue}
          placeholder="0"
          keyboardType="decimal-pad"
          editable={!readOnly}
        />
        <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional" editable={!readOnly} />
        {showBankFeedLink ? (
          <>
            <Text style={styles.hint}>
              Connect your bank and turn on a savings account to track its balance on Assets.
            </Text>
            <Btn label="Bank balances" variant="secondary" onPress={onOpenBankFeed} />
          </>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {readOnly ? (
          <Text style={styles.hint}>Only household admins can change accounts.</Text>
        ) : (
          <>
            <Btn
              label={account ? 'Save' : 'Add account'}
              onPress={() => void onSave({ name, kind, institution, value, notes })}
              busy={busy}
              disabled={!name.trim()}
            />
            {account && onDelete ? (
              <Btn label="Remove" variant="danger" onPress={() => void onDelete()} disabled={busy} />
            ) : null}
          </>
        )}
      </View>
    </Sheet>
  );
}

export function BudgetCadenceFields({
  cadence,
  anchorMonth,
  readOnly,
  onChange,
}: {
  cadence: FinanceBudgetLineCadence;
  anchorMonth: number;
  readOnly?: boolean;
  onChange: (cadence: FinanceBudgetLineCadence, anchorMonth: number) => void;
}) {
  return (
    <>
      <Text style={styles.label}>How often</Text>
      <View style={styles.wrap}>
        {BUDGET_CADENCES.map((item) => (
          <Pill
            key={item}
            label={cadenceLabel(item)}
            active={cadence === item}
            onPress={
              readOnly
                ? undefined
                : () =>
                    onChange(
                      item,
                      item === 'monthly'
                        ? anchorMonth
                        : cadence === 'monthly'
                          ? calendarMonthNumber()
                          : anchorMonth,
                    )
            }
          />
        ))}
      </View>
      {cadence !== 'monthly' ? (
        <>
          <Text style={styles.label}>Lands in</Text>
          <View style={styles.wrap}>
            {MONTH_SHORT_NAMES.map((label, index) => (
              <Pill
                key={label}
                label={label}
                active={anchorMonth === index + 1}
                onPress={readOnly ? undefined : () => onChange(cadence, index + 1)}
              />
            ))}
          </View>
          <Text style={styles.hint}>
            Due {cadenceDueLabel(cadence, anchorMonth)} — the full amount sits in those months. Use “As monthly amounts”
            on the budget to spread it across the year.
          </Text>
        </>
      ) : null}
    </>
  );
}

type LineMenuId = 'parent' | 'schedule' | 'anchor';

type ScheduleKey =
  | 'monthly'
  | `repeat:${Exclude<RepeatCycle, 'monthly'>}`
  | `cadence:${Exclude<FinanceBudgetLineCadence, 'monthly'>}`;

const SCHEDULE_OPTIONS: { value: ScheduleKey; label: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  ...REPEAT_CYCLES.filter((cycle): cycle is Exclude<RepeatCycle, 'monthly'> => cycle !== 'monthly').map(
    (cycle) => ({ value: `repeat:${cycle}` as const, label: repeatCycleLabel(cycle) }),
  ),
  ...BUDGET_CADENCES.filter(
    (item): item is Exclude<FinanceBudgetLineCadence, 'monthly'> => item !== 'monthly',
  ).map((item) => ({ value: `cadence:${item}` as const, label: cadenceLabel(item) })),
];

function scheduleKeyOf(repeatCycle: RepeatCycle | null, cadence: FinanceBudgetLineCadence): ScheduleKey {
  if (repeatCycle && repeatCycle !== 'monthly') return `repeat:${repeatCycle}`;
  if (cadence !== 'monthly') return `cadence:${cadence}`;
  return 'monthly';
}

function applyScheduleKey(key: ScheduleKey): {
  cadence: FinanceBudgetLineCadence;
  repeatCycle: RepeatCycle | null;
} {
  if (key === 'monthly') return { cadence: 'monthly', repeatCycle: null };
  if (key.startsWith('repeat:')) {
    return { cadence: 'monthly', repeatCycle: key.slice('repeat:'.length) as RepeatCycle };
  }
  return { cadence: key.slice('cadence:'.length) as FinanceBudgetLineCadence, repeatCycle: null };
}

function MenuSelect<T extends string | number | null>({
  id,
  label,
  value,
  valueLabel,
  open,
  options,
  disabled,
  onToggle,
  onSelect,
}: {
  id: LineMenuId;
  label: string;
  value: T;
  valueLabel: string;
  open: boolean;
  options: { value: T; label: string }[];
  disabled?: boolean;
  onToggle: (id: LineMenuId) => void;
  onSelect: (value: T) => void;
}) {
  return (
    <View style={[styles.menuSelect, open && styles.menuSelectOpen]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open, disabled: Boolean(disabled) }}
        disabled={disabled}
        onPress={() => onToggle(id)}
        style={({ pressed }) => [
          styles.menuSelectTrigger,
          open && styles.menuSelectTriggerOpen,
          pressed && !disabled && styles.menuSelectPressed,
          disabled && styles.menuSelectDisabled,
        ]}>
        <Text style={styles.menuSelectLabel}>{label}</Text>
        <View style={styles.menuSelectValueWrap}>
          <Text style={styles.menuSelectValue} numberOfLines={1}>
            {valueLabel}
          </Text>
          <Text style={styles.menuSelectChev}>{open ? '▴' : '▾'}</Text>
        </View>
      </Pressable>
      {open ? (
        <View style={styles.menuSelectMenu}>
          {options.map((option, index) => {
            const selected = option.value === value;
            return (
              <Pressable
                key={`${id}-${String(option.value)}`}
                onPress={() => onSelect(option.value)}
                style={[
                  styles.menuSelectItem,
                  index > 0 && styles.menuSelectItemBorder,
                  selected && styles.menuSelectItemActive,
                ]}>
                <Text
                  style={[styles.menuSelectItemLabel, selected && styles.menuSelectItemLabelActive]}
                  numberOfLines={1}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

export function BudgetLineSheet({
  visible,
  line,
  lines,
  defaultKind,
  forcedParentId,
  onClose,
  onSave,
  onDelete,
  onAddSub,
  onRemoveSub,
  busy,
  error,
  readOnly,
}: {
  visible: boolean;
  line: FinanceBudgetLine | null;
  lines: readonly FinanceBudgetLine[];
  defaultKind: FinanceBudgetLineKind;
  forcedParentId?: string | null;
  onClose: () => void;
  onSave: (draft: BudgetLineDraft) => Promise<void>;
  onDelete?: () => Promise<void>;
  onAddSub?: () => void;
  onRemoveSub?: (child: FinanceBudgetLine) => Promise<void>;
  busy?: boolean;
  error?: string | null;
  readOnly?: boolean;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<FinanceBudgetLineKind>(defaultKind);
  const [planned, setPlanned] = useState('');
  const [cadence, setCadence] = useState<FinanceBudgetLineCadence>('monthly');
  const [anchorMonth, setAnchorMonth] = useState(calendarMonthNumber);
  const [parentId, setParentId] = useState<string | null>(null);
  const [repeatCycle, setRepeatCycle] = useState<RepeatCycle | null>(null);
  const [repeatAnchorDate, setRepeatAnchorDate] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<LineMenuId | null>(null);
  const children = useMemo(
    () => (line ? lines.filter((item) => item.parentId === line.id) : []),
    [line, lines],
  );
  const hasChildren = children.length > 0;
  const parentOptions = eligibleParentLines(lines, kind, line?.id);
  const selectedParent = lines.find((item) => item.id === (forcedParentId ?? parentId)) ?? null;
  const addingUnder = Boolean(forcedParentId || selectedParent);
  const scheduleKey = scheduleKeyOf(repeatCycle, cadence);
  const scheduleLabel = SCHEDULE_OPTIONS.find((item) => item.value === scheduleKey)?.label ?? 'Monthly';
  const amountLabel = repeatCycle
    ? `Amount each ${repeatCycleLabel(repeatCycle).toLowerCase()}`
    : cadenceAmountLabel(cadence);
  const showMeta = !forcedParentId && !hasChildren;
  const showSchedule = !hasChildren;
  const showAnchor = showSchedule && !repeatCycle && cadence !== 'monthly';
  const captureSurplus = Boolean(line?.captureSurplus);

  useEffect(() => {
    if (!visible) return;
    setName(line?.name ?? '');
    setKind(line?.kind ?? defaultKind);
    setPlanned(line ? String(line.planned) : '');
    setCadence(line?.cadence ?? 'monthly');
    setAnchorMonth(line?.anchorMonth ?? calendarMonthNumber());
    setParentId(forcedParentId ?? line?.parentId ?? null);
    setRepeatCycle(line?.repeatCycle ?? null);
    setRepeatAnchorDate(line?.repeatAnchorDate ?? null);
    setOpenMenu(null);
  }, [defaultKind, forcedParentId, line, visible]);

  function toggleMenu(id: LineMenuId) {
    if (readOnly) return;
    setOpenMenu((current) => (current === id ? null : id));
  }

  function pickSchedule(key: ScheduleKey) {
    const next = applyScheduleKey(key);
    setCadence(next.cadence);
    setRepeatCycle(next.repeatCycle);
    if (next.repeatCycle) {
      setRepeatAnchorDate((current) => current ?? monthStartIso());
      setOpenMenu(null);
      return;
    }
    setRepeatAnchorDate(null);
    if (next.cadence !== 'monthly' && cadence === 'monthly') {
      setAnchorMonth(calendarMonthNumber());
    }
    setOpenMenu(next.cadence === 'monthly' ? null : 'anchor');
  }

  return (
    <Sheet
      visible={visible}
      title={
        line
          ? 'Edit category'
          : addingUnder
            ? `Add to ${selectedParent?.name ?? 'category'}`
            : 'Add category'
      }
      onClose={onClose}>
      <View style={styles.stack}>
        <Field
          label={addingUnder ? 'Subcategory' : 'Name'}
          value={name}
          onChangeText={setName}
          placeholder={addingUnder ? 'Netflix' : 'Groceries & food'}
          autoCapitalize="words"
          editable={!readOnly}
        />
        {showMeta ? (
          <>
            <View style={styles.kindToggle}>
              {([
                ['expense', 'Expense'],
                ['income', 'Income'],
              ] as const).map(([value, label]) => {
                const on = kind === value;
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on, disabled: Boolean(readOnly) }}
                    disabled={readOnly}
                    onPress={() => {
                      setKind(value);
                      setParentId(null);
                      setOpenMenu(null);
                    }}
                    style={[styles.kindToggleBtn, on && styles.kindToggleBtnOn, readOnly && styles.menuSelectDisabled]}>
                    <Text style={[styles.kindToggleLabel, on && styles.kindToggleLabelOn]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.menuGroup}>
              <MenuSelect
                id="parent"
                label="Under"
                value={parentId}
                valueLabel={selectedParent?.name ?? 'Top level'}
                open={openMenu === 'parent'}
                disabled={readOnly || captureSurplus}
                options={[
                  { value: null, label: 'Top level' },
                  ...parentOptions.map((item) => ({ value: item.id, label: item.name })),
                ]}
                onToggle={toggleMenu}
                onSelect={(value) => {
                  setParentId(value);
                  setOpenMenu(null);
                }}
              />
            </View>
          </>
        ) : null}
        {showSchedule ? (
          <View style={styles.menuGroup}>
            <MenuSelect
              id="schedule"
              label="How often"
              value={scheduleKey}
              valueLabel={scheduleLabel}
              open={openMenu === 'schedule'}
              disabled={readOnly}
              options={SCHEDULE_OPTIONS}
              onToggle={toggleMenu}
              onSelect={pickSchedule}
            />
            {showAnchor ? (
              <MenuSelect
                id="anchor"
                label="Lands in"
                value={anchorMonth}
                valueLabel={MONTH_SHORT_NAMES[anchorMonth - 1] ?? 'Month'}
                open={openMenu === 'anchor'}
                disabled={readOnly}
                options={MONTH_SHORT_NAMES.map((label, index) => ({
                  value: index + 1,
                  label,
                }))}
                onToggle={toggleMenu}
                onSelect={(value) => {
                  setAnchorMonth(value);
                  setOpenMenu(null);
                }}
              />
            ) : null}
          </View>
        ) : null}
        {showSchedule ? (
          <Field
            label={amountLabel}
            value={planned}
            onChangeText={setPlanned}
            placeholder="0"
            keyboardType="decimal-pad"
            editable={!readOnly}
          />
        ) : null}
        {hasChildren ? (
          <View style={styles.childList}>
            <Text style={styles.label}>Subcategories</Text>
            {children.map((child) => (
              <View key={child.id} style={styles.childRow}>
                <Text style={styles.childName} numberOfLines={1}>
                  {child.name}
                </Text>
                {!readOnly && onRemoveSub ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${child.name}`}
                    disabled={busy}
                    hitSlop={8}
                    onPress={() => void onRemoveSub(child)}>
                    <Text style={styles.childRemove}>Remove</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {readOnly ? (
          <Text style={styles.hint}>Only household admins can change the budget.</Text>
        ) : (
          <>
            <Btn
              label={line ? 'Save' : addingUnder ? 'Add subcategory' : 'Add category'}
              onPress={() =>
                void onSave({
                  kind: selectedParent?.kind ?? kind,
                  name,
                  planned: hasChildren ? String(line?.planned ?? 0) : planned,
                  cadence,
                  anchorMonth,
                  parentId: forcedParentId ?? parentId,
                  autoApply: hasChildren || captureSurplus ? false : Boolean(line?.autoApply),
                  captureSurplus,
                  repeatCycle: hasChildren ? null : repeatCycle,
                  repeatAnchorDate: hasChildren ? null : repeatCycle ? repeatAnchorDate ?? monthStartIso() : null,
                })
              }
              busy={busy}
              disabled={!name.trim()}
            />
            {line && !line.parentId && onAddSub && !forcedParentId ? (
              <Btn
                label="Add subcategory"
                variant="secondary"
                onPress={onAddSub}
                disabled={busy || captureSurplus}
              />
            ) : null}
            {line && onDelete ? (
              <Btn
                label={hasChildren ? 'Remove category & subcategories' : 'Remove category'}
                variant="danger"
                onPress={() => void onDelete()}
                disabled={busy}
              />
            ) : null}
          </>
        )}
      </View>
    </Sheet>
  );
}

export function BudgetEntrySheet({
  visible,
  lines,
  monthLines,
  selectedLineId,
  monthLabel: _monthLabel,
  currency,
  onClose,
  onSave,
  busy,
  error,
}: {
  visible: boolean;
  lines: readonly FinanceBudgetLine[];
  /** Current month lines (with spent) — used to nudge gifts off empty expense returns. */
  monthLines?: readonly FinanceBudgetLine[];
  selectedLineId?: string | null;
  monthLabel: string;
  currency: string;
  onClose: () => void;
  onSave: (draft: BudgetEntryDraft, line: FinanceBudgetLine) => Promise<void>;
  busy?: boolean;
  error?: string | null;
}) {
  const [step, setStep] = useState<'category' | 'details'>('details');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [lineId, setLineId] = useState<string | null>(selectedLineId ?? null);
  const [lockedLine, setLockedLine] = useState(Boolean(selectedLineId));
  const [entryKind, setEntryKind] = useState<'spend' | 'return' | 'income'>('spend');
  const selected = lines.find((line) => line.id === lineId) ?? null;
  const amountValue = useMemo(() => evalMoneyExpression(amount), [amount]);
  const amountPreview = moneyExpressionHasOp(amount) && amountValue != null && amountValue > 0 ? amountValue : null;

  useEffect(() => {
    if (!visible) return;
    const preselected = lines.find((line) => line.id === selectedLineId) ?? null;
    const kind: 'spend' | 'return' | 'income' =
      preselected?.kind === 'income' ? 'income' : 'spend';
    setEntryKind(kind);
    setDescription('');
    setAmount('');
    setLineId(preselected?.id ?? null);
    setLockedLine(Boolean(preselected));
    setStep(preselected ? 'details' : 'category');
  }, [lines, selectedLineId, visible]);

  function chooseKind(next: 'spend' | 'return' | 'income') {
    setEntryKind(next);
    if (
      selected &&
      ((next === 'income' && selected.kind !== 'income') || (next !== 'income' && selected.kind !== 'expense'))
    ) {
      setLineId(null);
      if (!lockedLine) setStep('category');
    }
  }

  function pickCategory(assignment: Extract<StatementAssignment, { kind: FinanceBudgetLineKind }>) {
    const match = lines.find(
      (line) =>
        line.kind === assignment.kind &&
        line.name.trim().toLowerCase() === assignment.name.trim().toLowerCase(),
    );
    if (!match) return;
    setLineId(match.id);
    if (match.kind === 'income') setEntryKind('income');
    else if (entryKind === 'income') setEntryKind('spend');
    setStep('details');
  }

  function commitAmount() {
    if (amountValue == null || amountValue <= 0) return;
    if (!moneyExpressionHasOp(amount)) return;
    setAmount(String(amountValue));
  }

  const picking = step === 'category';
  const title = picking
    ? 'Pick category'
    : entryKind === 'return'
      ? selected
        ? `Return to ${selected.name}`
        : 'Add return'
      : entryKind === 'income'
        ? selected
          ? `Add to ${selected.name}`
          : 'Add income'
        : selected
          ? `Add to ${selected.name}`
          : 'Add item';

  const saveLabel =
    entryKind === 'return' ? 'Add return' : entryKind === 'income' ? 'Add income' : selected ? 'Add expense' : 'Add item';

  const monthSpent = selected
    ? (monthLines ?? lines).find((line) => line.id === selected.id)?.spent ?? selected.spent
    : 0;
  const sundry = sundryIncomeLine(lines);
  const suggestSundry = entryKind === 'return' && selected?.kind === 'expense' && monthSpent <= 0 && Boolean(sundry);

  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      {picking ? (
        <View style={styles.stack}>
          <BudgetCategoryTreePicker
            lines={lines}
            selectedId={lineId}
            showIgnore={false}
            onPick={pickCategory}
          />
        </View>
      ) : (
        <View style={styles.stack}>
          <View style={styles.kindRow}>
            {(
              [
                ['spend', 'Spend'],
                ['return', 'Return'],
                ['income', 'Income'],
              ] as const
            ).map(([value, label]) => (
              <Pressable
                key={value}
                onPress={() => chooseKind(value)}
                style={[styles.kindChip, entryKind === value && styles.kindChipOn]}>
                <Text style={[styles.kindLabel, entryKind === value && styles.kindLabelOn]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {suggestSundry && sundry ? (
            <Pressable
              onPress={() => {
                setEntryKind('income');
                setLineId(sundry.id);
              }}
              style={styles.suggestRow}>
              <Text style={styles.hitName}>Gift or extra money? Use {SUNDRY_INCOME_NAME}</Text>
            </Pressable>
          ) : null}
          {!lockedLine ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setStep('category')}
              style={({ pressed }) => [styles.categoryPick, pressed && styles.categoryPickPressed]}>
              <Text style={styles.categoryPickLabel}>
                {selected ? linePathName(selected, lines) : 'Choose category'}
              </Text>
              <Text style={styles.categoryPickAction}>Change</Text>
            </Pressable>
          ) : null}
          <Field
            label="What was it"
            value={description}
            onChangeText={setDescription}
            placeholder={
              entryKind === 'return' ? 'Amazon return' : entryKind === 'income' ? 'Birthday gift' : 'Woolworths food shop'
            }
            autoCapitalize="sentences"
            autoFocus
          />
          <Field
            label="Amount"
            value={amount}
            onChangeText={setAmount}
            onBlur={commitAmount}
            placeholder="50+30"
            keyboardType="default"
          />
          {amountPreview != null ? (
            <Text style={styles.hint}>= {formatMoney(amountPreview, currency)}</Text>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Btn
            label={saveLabel}
            onPress={() =>
              selected &&
              amountValue != null &&
              void onSave({ description, amount: String(amountValue), entryKind }, selected)
            }
            busy={busy}
            disabled={!selected || !description.trim() || amountValue == null || amountValue <= 0}
          />
        </View>
      )}
    </Sheet>
  );
}

export function PortfolioSheet({
  visible,
  portfolio,
  onClose,
  onSave,
  onDelete,
  busy,
  error,
  readOnly,
}: {
  visible: boolean;
  portfolio: FinanceSharePortfolio | null;
  onClose: () => void;
  onSave: (draft: PortfolioDraft) => Promise<void>;
  onDelete?: () => Promise<void>;
  busy?: boolean;
  error?: string | null;
  readOnly?: boolean;
}) {
  const [name, setName] = useState('');
  const [broker, setBroker] = useState('');
  const [holderId, setHolderId] = useState('');
  const [postcode, setPostcode] = useState('');
  const kind = holderIdKind(holderId);

  useEffect(() => {
    if (!visible) return;
    setName(portfolio?.name ?? '');
    setBroker(portfolio?.broker ?? '');
    setHolderId(portfolio?.holderId ?? '');
    setPostcode(portfolio?.postcode ?? '');
  }, [portfolio, visible]);

  return (
    <Sheet visible={visible} title={portfolio ? 'Edit portfolio' : 'Add portfolio'} onClose={onClose}>
      <View style={styles.stack}>
        <Field label="Name" value={name} onChangeText={setName} placeholder="CommSec" autoCapitalize="words" editable={!readOnly} />
        <Field label="Broker" value={broker} onChangeText={setBroker} placeholder="Optional" editable={!readOnly} />
        <Field
          label="HIN or SRN"
          value={holderId}
          onChangeText={setHolderId}
          placeholder="X0001234567"
          autoCapitalize="characters"
          editable={!readOnly}
        />
        <Text style={styles.hint}>
          {kind
            ? `${kind === 'hin' ? 'HIN' : 'SRN'} ${formatHolderId(holderId)} is saved for a future registry feed. CHESS does not let consumer apps look up holdings from a number alone.`
            : 'A HIN starts with X and 10 digits. An SRN starts with I. BGL can import from this because it pays Computershare, Automic, and other registries — we cannot yet.'}
        </Text>
        <Field
          label="Postcode"
          value={postcode}
          onChangeText={setPostcode}
          placeholder="Registries often match on this"
          keyboardType="number-pad"
          editable={!readOnly}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {readOnly ? (
          <Text style={styles.hint}>Only household admins can change portfolios.</Text>
        ) : (
          <>
            <Btn
              label={portfolio ? 'Save' : 'Add portfolio'}
              onPress={() => void onSave({ name, broker, holderId, postcode })}
              busy={busy}
              disabled={!name.trim()}
            />
            {portfolio && onDelete ? (
              <Btn label="Remove" variant="danger" onPress={() => void onDelete()} disabled={busy} />
            ) : null}
          </>
        )}
      </View>
    </Sheet>
  );
}

export function HoldingSheet({
  visible,
  holding,
  onClose,
  onSave,
  onDelete,
  busy,
  error,
  readOnly,
}: {
  visible: boolean;
  holding: FinanceShareHolding | null;
  onClose: () => void;
  onSave: (draft: HoldingDraft) => Promise<void>;
  onDelete?: () => Promise<void>;
  busy?: boolean;
  error?: string | null;
  readOnly?: boolean;
}) {
  const [symbol, setSymbol] = useState('');
  const [units, setUnits] = useState('');
  const [costPerUnit, setCostPerUnit] = useState('');
  const [name, setName] = useState('');

  useEffect(() => {
    if (!visible) return;
    setSymbol(holding?.symbol ?? '');
    setUnits(holding ? String(holding.units) : '');
    setCostPerUnit(holding?.costPerUnit != null ? String(holding.costPerUnit) : '');
    setName(holding?.name ?? '');
  }, [holding, visible]);

  return (
    <Sheet visible={visible} title={holding ? 'Edit holding' : 'Add holding'} onClose={onClose}>
      <View style={styles.stack}>
        <Field label="ASX code" value={symbol} onChangeText={setSymbol} placeholder="CBA" autoCapitalize="characters" editable={!readOnly} />
        <Field label="Company" value={name} onChangeText={setName} placeholder="Filled from the quote when you refresh" editable={!readOnly} />
        <Field label="Units" value={units} onChangeText={setUnits} placeholder="0" keyboardType="decimal-pad" editable={!readOnly} />
        <Field label="Average cost" value={costPerUnit} onChangeText={setCostPerUnit} placeholder="Optional" keyboardType="decimal-pad" editable={!readOnly} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {readOnly ? (
          <Text style={styles.hint}>Only household admins can change holdings.</Text>
        ) : (
          <>
            <Btn
              label={holding ? 'Save' : 'Add holding'}
              onPress={() => void onSave({ symbol, units, costPerUnit, name })}
              busy={busy}
              disabled={!symbol.trim()}
            />
            {holding && onDelete ? (
              <Btn label="Remove" variant="danger" onPress={() => void onDelete()} disabled={busy} />
            ) : null}
          </>
        )}
      </View>
    </Sheet>
  );
}

export function CryptoHoldingSheet({
  visible,
  holding,
  onClose,
  onSave,
  onDelete,
  busy,
  error,
  readOnly,
}: {
  visible: boolean;
  holding: FinanceCryptoHolding | null;
  onClose: () => void;
  onSave: (draft: CryptoHoldingDraft) => Promise<void>;
  onDelete?: () => Promise<void>;
  busy?: boolean;
  error?: string | null;
  readOnly?: boolean;
}) {
  const [symbol, setSymbol] = useState('');
  const [units, setUnits] = useState('');
  const [costPerUnit, setCostPerUnit] = useState('');
  const [name, setName] = useState('');

  useEffect(() => {
    if (!visible) return;
    setSymbol(holding?.symbol ?? '');
    setUnits(holding ? String(holding.units) : '');
    setCostPerUnit(holding?.costPerUnit != null ? String(holding.costPerUnit) : '');
    setName(holding?.name ?? '');
  }, [holding, visible]);

  return (
    <Sheet visible={visible} title={holding ? 'Edit crypto' : 'Add crypto'} onClose={onClose}>
      <View style={styles.stack}>
        <Field
          label="Symbol"
          value={symbol}
          onChangeText={setSymbol}
          placeholder="BTC"
          autoCapitalize="characters"
          editable={!readOnly}
        />
        <Field
          label="Name"
          value={name}
          onChangeText={setName}
          placeholder="Filled from the quote when you refresh"
          editable={!readOnly}
        />
        <Field
          label="Amount"
          value={units}
          onChangeText={setUnits}
          placeholder="0.5"
          keyboardType="decimal-pad"
          editable={!readOnly}
        />
        <Field
          label="Average cost"
          value={costPerUnit}
          onChangeText={setCostPerUnit}
          placeholder="Optional"
          keyboardType="decimal-pad"
          editable={!readOnly}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {readOnly ? (
          <Text style={styles.hint}>Only household admins can change crypto holdings.</Text>
        ) : (
          <>
            <Btn
              label={holding ? 'Save' : 'Add holding'}
              onPress={() => void onSave({ symbol, units, costPerUnit, name })}
              busy={busy}
              disabled={!symbol.trim()}
            />
            {holding && onDelete ? (
              <Btn label="Remove" variant="danger" onPress={() => void onDelete()} disabled={busy} />
            ) : null}
          </>
        )}
      </View>
    </Sheet>
  );
}

export function MetalHoldingSheet({
  visible,
  holding,
  onClose,
  onSave,
  onDelete,
  busy,
  error,
  readOnly,
}: {
  visible: boolean;
  holding: FinanceMetalHolding | null;
  onClose: () => void;
  onSave: (draft: MetalHoldingDraft) => Promise<void>;
  onDelete?: () => Promise<void>;
  busy?: boolean;
  error?: string | null;
  readOnly?: boolean;
}) {
  const [metal, setMetal] = useState<MetalKind>('gold');
  const [unit, setUnit] = useState<MetalUnit>('oz');
  const [weight, setWeight] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [costPerUnit, setCostPerUnit] = useState('');
  const [premiumPercent, setPremiumPercent] = useState('');
  const [name, setName] = useState('');

  useEffect(() => {
    if (!visible) return;
    setMetal(holding?.metal ?? 'gold');
    setUnit(holding?.unit ?? 'oz');
    setWeight(holding ? String(holding.weight) : '');
    setQuantity(holding ? String(holding.quantity) : '1');
    setCostPerUnit(holding?.costPerUnit != null ? String(holding.costPerUnit) : '');
    setPremiumPercent(holding?.premiumPercent ? String(holding.premiumPercent) : '');
    setName(holding?.name ?? '');
  }, [holding, visible]);

  function chooseUnit(next: MetalUnit) {
    if (readOnly || next === unit) return;
    const parsedWeight = parseMetalWeight(weight);
    const parsedCost = parseMoney(costPerUnit);
    if (parsedWeight != null) setWeight(String(convertMetalWeight(parsedWeight, unit, next)));
    if (parsedCost != null) setCostPerUnit(String(convertMetalCostPerUnit(parsedCost, unit, next)));
    setUnit(next);
  }

  return (
    <Sheet visible={visible} title={holding ? 'Edit metal' : 'Add metal'} onClose={onClose}>
      <View style={styles.stack}>
        <OptionTiles
          label="Metal"
          rows={METAL_KINDS.map((item) => ({
            key: item,
            label: metalKindLabel(item),
            active: metal === item,
            disabled: readOnly,
            onPress: readOnly ? undefined : () => setMetal(item),
          }))}
        />
        <Field
          label="Label"
          value={name}
          onChangeText={setName}
          placeholder="1oz proof silver coin"
          editable={!readOnly}
        />
        <OptionTiles
          label="Weight unit"
          rows={METAL_UNITS.map((item) => ({
            key: item,
            label: metalUnitLabel(item),
            active: unit === item,
            disabled: readOnly,
            onPress: readOnly ? undefined : () => chooseUnit(item),
          }))}
        />
        <Field
          label="Weight each"
          value={weight}
          onChangeText={setWeight}
          placeholder="1"
          keyboardType="decimal-pad"
          editable={!readOnly}
        />
        <Field
          label="Quantity"
          value={quantity}
          onChangeText={setQuantity}
          placeholder="1"
          keyboardType="number-pad"
          editable={!readOnly}
        />
        <Field
          label={`Average cost per ${metalUnitLongLabel(unit)}`}
          value={costPerUnit}
          onChangeText={setCostPerUnit}
          placeholder="Optional"
          keyboardType="decimal-pad"
          editable={!readOnly}
        />
        <Field
          label="Premium over spot %"
          value={premiumPercent}
          onChangeText={setPremiumPercent}
          placeholder="0"
          keyboardType="decimal-pad"
          editable={!readOnly}
        />
        <Text style={styles.hint}>
          Spot is the latest troy-ounce quote in your currency. Weight is for one piece, and quantity is how many you have. Leave premium blank to value at spot, or enter 10 for coins worth 10% more.
        </Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {readOnly ? (
          <Text style={styles.hint}>Only household admins can change metal holdings.</Text>
        ) : (
          <>
            <Btn
              label={holding ? 'Save' : 'Add holding'}
              onPress={() => void onSave({ metal, weight, quantity, unit, costPerUnit, premiumPercent, name })}
              busy={busy}
              disabled={!weight.trim()}
            />
            {holding && onDelete ? (
              <Btn label="Remove" variant="danger" onPress={() => void onDelete()} disabled={busy} />
            ) : null}
          </>
        )}
      </View>
    </Sheet>
  );
}

const IMPORT_FORMAT_LABEL = {
  csv: 'CSV holdings',
  chess: 'CHESS statement',
  lines: 'Symbol list',
} as const;

function pickShareImportFile(): Promise<string | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.txt,text/csv,text/plain';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      void file.text().then(resolve, () => resolve(null));
    };
    input.click();
  });
}

export function ImportHoldingsSheet({
  visible,
  portfolioName,
  hasHolderId,
  currency,
  onClose,
  onImport,
  busy,
  error,
}: {
  visible: boolean;
  portfolioName: string;
  hasHolderId: boolean;
  currency: string;
  onClose: () => void;
  onImport: (parsed: ShareImportResult) => Promise<void>;
  busy?: boolean;
  error?: string | null;
}) {
  const [text, setText] = useState('');
  const parsed = useMemo(() => parseShareImport(text), [text]);

  useEffect(() => {
    if (!visible) return;
    setText('');
  }, [visible]);

  async function pasteClipboard() {
    const next = await Clipboard.getStringAsync();
    if (next.trim()) setText(next);
  }

  async function chooseFile() {
    const next = await pickShareImportFile();
    if (next?.trim()) setText(next);
  }

  const preview = parsed.holdings.slice(0, 12);

  return (
    <Sheet visible={visible} title={`Import into ${portfolioName}`} onClose={onClose}>
      <View style={styles.stack}>
        <Text style={styles.hint}>
          Paste a CommSec (or similar) holdings CSV, a CHESS holding statement, or lines like CBA,50,90. Duplicate
          codes are merged. Choose a CSV file or paste from the clipboard. This does not log into a broker.
        </Text>
        <Field
          label="CSV or CHESS text"
          value={text}
          onChangeText={setText}
          placeholder="Code,Quantity,Average Price…"
          multiline
          numberOfLines={8}
          textAlignVertical="top"
          style={styles.paste}
        />
        <View style={styles.wrap}>
          <Btn label="Paste" variant="secondary" onPress={() => void pasteClipboard()} />
          {Platform.OS === 'web' ? (
            <Btn label="Choose CSV" variant="secondary" onPress={() => void chooseFile()} />
          ) : null}
        </View>
        {text.trim() ? (
          parsed.holdings.length > 0 ? (
            <>
              <Text style={styles.hint}>
                {IMPORT_FORMAT_LABEL[parsed.format]} · {parsed.holdings.length} holding
                {parsed.holdings.length === 1 ? '' : 's'}
                {parsed.skipped > 0 ? ` · skipped ${parsed.skipped}` : ''}
                {parsed.holderId
                  ? hasHolderId
                    ? ` · ${holderIdLabel(parsed.holderKind)} ${parsed.holderId} (already saved)`
                    : ` · will save ${holderIdLabel(parsed.holderKind)} ${parsed.holderId}`
                  : ''}
              </Text>
              {preview.map((holding) => (
                <View key={holding.symbol} style={styles.previewRow}>
                  <View style={styles.hitCopy}>
                    <Text style={styles.hitName}>{holding.symbol}</Text>
                    <Text style={styles.hint}>
                      {holding.name ? `${holding.name} · ` : ''}
                      {holding.units} units
                      {holding.costPerUnit != null ? ` · cost ${formatMoney(holding.costPerUnit, currency)}` : ''}
                    </Text>
                  </View>
                  <Text style={styles.hitValue}>
                    {holding.lastPrice != null ? formatMoney(holding.lastPrice, currency) : '—'}
                  </Text>
                </View>
              ))}
              {parsed.holdings.length > preview.length ? (
                <Text style={styles.hint}>+{parsed.holdings.length - preview.length} more</Text>
              ) : null}
            </>
          ) : (
            <Text style={styles.error}>No ASX holdings found. Check the columns include a code and quantity.</Text>
          )
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Btn
          label={busy ? 'Importing…' : 'Import holdings'}
          onPress={() => void onImport(parsed)}
          busy={busy}
          disabled={parsed.holdings.length === 0 || busy}
        />
      </View>
    </Sheet>
  );
}

export function CollectibleSheet({
  visible,
  collectible,
  currency,
  onClose,
  onSave,
  onDelete,
  busy,
  error,
  readOnly,
}: {
  visible: boolean;
  collectible: FinanceCollectible | null;
  currency: string;
  onClose: () => void;
  onSave: (draft: CollectibleDraft) => Promise<void>;
  onDelete?: () => Promise<void>;
  busy?: boolean;
  error?: string | null;
  readOnly?: boolean;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CollectibleKind>('lego');
  const [condition, setCondition] = useState<CollectibleCondition>('new');
  const [quantity, setQuantity] = useState('1');
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<CollectibleSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [catalogId, setCatalogId] = useState('');
  const [source, setSource] = useState(sourceForKind('lego'));
  const [sourceUrl, setSourceUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [purchasedValue, setPurchasedValue] = useState('');
  const [marketValue, setMarketValue] = useState('');
  const [notes, setNotes] = useState('');
  const [valuedAt, setValuedAt] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setName(collectible?.name ?? '');
    setKind(collectible?.kind ?? 'lego');
    setCondition(collectible?.condition ?? 'new');
    setQuantity(collectible ? String(collectible.quantity) : '1');
    setQuery('');
    setHits([]);
    setSearchError(null);
    setCatalogId(collectible?.catalogId ?? '');
    setSource(collectible?.source ?? sourceForKind(collectible?.kind ?? 'lego'));
    setSourceUrl(collectible?.sourceUrl ?? '');
    setImageUrl(collectible?.imageUrl ?? '');
    setPurchasedValue(collectible?.purchasedValue != null ? String(collectible.purchasedValue) : '');
    setMarketValue(collectible ? String(collectible.marketValue) : '');
    setNotes(collectible?.notes ?? '');
    setValuedAt(collectible?.valuedAt ?? null);
  }, [collectible, visible]);

  function applyHit(hit: CollectibleSearchHit, nextCondition = condition, lookupIfEmpty = true) {
    setName(hit.name);
    setKind(hit.kind);
    setCatalogId(hit.catalogId);
    setSource(hit.source);
    setSourceUrl(hit.sourceUrl);
    setImageUrl(hit.imageUrl ?? '');
    const value = pickCollectibleValue(hit, nextCondition);
    setMarketValue(value != null ? String(value) : '');
    setValuedAt(new Date().toISOString());
    setHits([]);
    setQuery('');
    if (lookupIfEmpty && value == null && hit.catalogId) {
      void enrichHit(hit, nextCondition);
    }
  }

  async function enrichHit(hit: CollectibleSearchHit, nextCondition: CollectibleCondition) {
    setSearchError(null);
    setLookingUp(true);
    try {
      const detailed = await lookupCollectibleCatalog({
        kind: hit.kind,
        catalogId: hit.catalogId,
        sourceUrl: hit.sourceUrl || null,
        currency,
      });
      applyHit(detailed, nextCondition, false);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setLookingUp(false);
    }
  }

  async function runSearch() {
    setSearchError(null);
    setSearching(true);
    try {
      const results = await searchCollectibleCatalog(kind, query, currency);
      setHits(results);
      if (results.length === 0) setSearchError(collectibleCatalogHint(kind));
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setSearching(false);
    }
  }

  async function refreshValue() {
    if (!catalogId.trim()) {
      setSearchError('Search the catalog first, or enter a value yourself.');
      return;
    }
    setSearchError(null);
    setLookingUp(true);
    try {
      const hit = await lookupCollectibleCatalog({
        kind,
        catalogId,
        sourceUrl: sourceUrl || null,
        currency,
      });
      applyHit(hit, condition);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setLookingUp(false);
    }
  }

  const catalogHint = collectibleCatalogHint(kind);

  return (
    <Sheet visible={visible} title={collectible ? 'Edit collectible' : 'Add collectible'} onClose={onClose}>
      <View style={styles.stack}>
        <OptionTiles
          label="Type"
          rows={COLLECTIBLE_KINDS.map((item) => ({
            key: item,
            label: collectibleKindLabel(item),
            active: kind === item,
            disabled: readOnly,
            onPress: readOnly
              ? undefined
              : () => {
                  setKind(item);
                  setSource(sourceForKind(item));
                  setHits([]);
                },
          }))}
        />
        {readOnly ? null : (
          <>
            <Field
              label="Search catalog"
              value={query}
              onChangeText={setQuery}
              placeholder={collectibleSearchPlaceholder(kind)}
              autoCapitalize="words"
              onSubmitEditing={() => void runSearch()}
            />
            <Text style={styles.hint}>{catalogHint}</Text>
            <Btn label="Search" onPress={() => void runSearch()} busy={searching} disabled={!query.trim() || searching} />
            {hits.map((hit) => (
              <Pressable key={`${hit.source}-${hit.catalogId}`} onPress={() => applyHit(hit)} style={styles.hit}>
                {hit.imageUrl ? <Image source={{ uri: hit.imageUrl }} style={styles.hitImage} /> : <View style={styles.hitImage} />}
                <View style={styles.hitCopy}>
                  <Text style={styles.hitName}>{hit.name}</Text>
                  <Text style={styles.hint}>
                    {hit.subtitle ? `${hit.subtitle} · ` : ''}
                    {collectibleSourceLabel(hit.source)}
                  </Text>
                </View>
                <Text style={styles.hitValue}>
                  {formatMoney(pickCollectibleValue(hit, condition), hit.currency || currency)}
                </Text>
              </Pressable>
            ))}
          </>
        )}
        <Field label="Name" value={name} onChangeText={setName} placeholder="Millennium Falcon" autoCapitalize="words" editable={!readOnly} />
        <OptionTiles
          label="Condition"
          rows={(['new', 'used'] as const).map((item) => ({
            key: item,
            label: collectibleConditionLabel(item),
            active: condition === item,
            disabled: readOnly,
            onPress: readOnly ? undefined : () => setCondition(item),
          }))}
        />
        <Field label="Quantity" value={quantity} onChangeText={setQuantity} placeholder="1" keyboardType="number-pad" editable={!readOnly} />
        <Field
          label="Market value each"
          value={marketValue}
          onChangeText={setMarketValue}
          placeholder="0"
          keyboardType="decimal-pad"
          editable={!readOnly}
        />
        <Field
          label="What you paid each"
          value={purchasedValue}
          onChangeText={setPurchasedValue}
          placeholder="Optional"
          keyboardType="decimal-pad"
          editable={!readOnly}
        />
        <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional" editable={!readOnly} />
        {searchError ? <Text style={styles.error}>{searchError}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {readOnly ? (
          <Text style={styles.hint}>Only household admins can change collectibles.</Text>
        ) : (
          <>
            {catalogId ? (
              <Btn label="Refresh catalog value" variant="secondary" onPress={() => void refreshValue()} busy={lookingUp} disabled={lookingUp || busy} />
            ) : null}
            <Btn
              label={collectible ? 'Save' : 'Add collectible'}
              onPress={() =>
                void onSave({
                  name,
                  kind,
                  condition,
                  quantity,
                  catalogId,
                  source,
                  sourceUrl,
                  imageUrl,
                  purchasedValue,
                  marketValue,
                  notes,
                  valuedAt,
                })
              }
              busy={busy}
              disabled={!name.trim()}
            />
            {collectible && onDelete ? (
              <Btn label="Remove" variant="danger" onPress={() => void onDelete()} disabled={busy} />
            ) : null}
          </>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.md, paddingBottom: space.lg },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  menuGroup: {
    gap: 8,
  },
  childList: { gap: 4 },
  childRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 44,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  childName: { color: colors.text, fontSize: 15, fontWeight: '700', flex: 1, minWidth: 0 },
  childRemove: { color: colors.danger, fontSize: 13, fontWeight: '700' },
  kindToggle: {
    flexDirection: 'row',
    gap: 8,
    padding: 4,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  kindToggleBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  kindToggleBtnOn: {
    backgroundColor: colors.accentSoft,
  },
  kindToggleLabel: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '700',
  },
  kindToggleLabelOn: {
    color: colors.accent,
  },
  menuSelect: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    overflow: 'hidden',
  },
  menuSelectOpen: {
    borderColor: colors.accentMuted,
    zIndex: 2,
  },
  menuSelectTrigger: {
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  menuSelectTriggerOpen: {
    backgroundColor: colors.bgHover,
  },
  menuSelectPressed: { opacity: 0.85 },
  menuSelectDisabled: { opacity: 0.55 },
  menuSelectLabel: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },
  menuSelectValueWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  menuSelectValue: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'right',
    flexShrink: 1,
  },
  menuSelectChev: {
    color: colors.textDim,
    fontSize: 13,
    fontWeight: '700',
  },
  menuSelectMenu: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bgCard,
  },
  menuSelectItem: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  menuSelectItemBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  menuSelectItemActive: {
    backgroundColor: colors.accentSoft,
  },
  menuSelectItemLabel: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  menuSelectItemLabelActive: {
    color: colors.accent,
    fontWeight: '800',
  },
  error: { color: colors.danger, fontSize: 13 },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  hit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  hitImage: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.bgHover,
  },
  hitCopy: { flex: 1, minWidth: 0 },
  hitName: { color: colors.text, fontSize: 14, fontWeight: '700' },
  hitValue: { color: colors.text, fontSize: 13, fontWeight: '800' },
  paste: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 160,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  suggestList: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  kindRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kindChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
  },
  kindChipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  kindLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  kindLabelOn: { color: colors.accent },
  categoryPick: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
  },
  categoryPickPressed: { opacity: 0.8 },
  categoryPickLabel: { color: colors.text, fontSize: 15, fontWeight: '700', flex: 1, minWidth: 0 },
  categoryPickAction: { color: colors.accent, fontSize: 13, fontWeight: '700' },
});
