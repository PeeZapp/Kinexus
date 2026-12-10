import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  accountKindLabel,
  accountsOfClass,
  canEditFinanceRecords,
  canManageFinances,
  formatMoney,
  netWorth,
  type FinanceAccount,
} from '@kinexus/domain';

import { Btn, ErrorText } from '@/src/features/household/ui';
import { BankFeedSheet } from '@/src/features/finances/budget/BankFeedSheet';
import { useBankFeed } from '@/src/features/finances/budget/use-bank-feed';
import { FinancesChrome } from '@/src/features/finances/FinancesShared';
import { AccountSheet } from '@/src/features/finances/sheets';
import { actionErrorMessage, useFinancesSync, type AccountDraft } from '@/src/features/finances/use-finances-sync';
import { EmptyState, LoadingState } from '@/src/features/shell/states';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useHousehold } from '@/src/lib/household';

export function AssetsScreen() {
  const { mode } = useExperienceMode();
  const { role } = useHousehold();
  const finances = useFinancesSync();
  const bankFeed = useBankFeed();
  const canDelete = canManageFinances(role);
  const canManage = canEditFinanceRecords(role);
  const desktop = mode === 'desktop';
  const [open, setOpen] = useState(false);
  const [bankFeedOpen, setBankFeedOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedBusy, setFeedBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const summary = useMemo(() => netWorth(finances.accounts), [finances.accounts]);
  const assets = useMemo(() => accountsOfClass(finances.accounts, 'asset'), [finances.accounts]);
  const debts = useMemo(() => accountsOfClass(finances.accounts, 'liability'), [finances.accounts]);
  const linkedIds = useMemo(
    () =>
      new Set(
        bankFeed.accounts
          .filter((row) => row.assetsEnabled && row.financeAccountId)
          .map((row) => row.financeAccountId!),
      ),
    [bankFeed.accounts],
  );
  const budgetId = finances.budget?.id ?? null;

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

  async function runFeed(fn: () => Promise<unknown>): Promise<boolean> {
    setActionError(null);
    setFeedBusy(true);
    try {
      await fn();
      return true;
    } catch (err) {
      setActionError(actionErrorMessage(err));
      return false;
    } finally {
      setFeedBusy(false);
    }
  }

  function openNew() {
    setEditing(null);
    setOpen(true);
  }

  function openEdit(account: FinanceAccount) {
    setEditing(account);
    setOpen(true);
  }

  function openBankFeed() {
    setOpen(false);
    setActionError(null);
    setBankFeedOpen(true);
  }

  if (finances.loading && finances.accounts.length === 0) {
    return <LoadingState label="Loading accounts…" />;
  }

  return (
    <>
      <FinancesChrome desktop={desktop} kicker="Family" title="Assets">
        <ErrorText message={finances.error ? actionErrorMessage(finances.error) : actionError} />
        {canManage ? (
          <View style={styles.actions}>
            <Btn label="Add account" onPress={openNew} disabled={!finances.online} />
            <Btn
              label="Bank balances"
              variant="secondary"
              onPress={openBankFeed}
              disabled={!finances.online || !budgetId}
            />
          </View>
        ) : null}
        {canManage && !budgetId ? (
          <Text style={styles.hint}>Set up Budget first — bank connections attach to your household budget.</Text>
        ) : null}
        {finances.accounts.length === 0 ? (
          <EmptyState
            title="Nothing on the books"
            body={
              canManage
                ? 'Connect a bank to track savings balances, or add the home, offset, and loans by hand.'
                : 'Only household admins can add accounts.'
            }
          />
        ) : (
          <>
            <AccountGroup
              title="What you own"
              total={formatMoney(summary.assets, finances.currency)}
              accounts={assets}
              currency={finances.currency}
              linkedIds={linkedIds}
              onOpen={openEdit}
            />
            <AccountGroup
              title="What you owe"
              total={formatMoney(summary.liabilities, finances.currency)}
              accounts={debts}
              currency={finances.currency}
              linkedIds={linkedIds}
              onOpen={openEdit}
              empty="No debts recorded."
            />
          </>
        )}
      </FinancesChrome>
      <AccountSheet
        visible={open}
        account={editing}
        busy={busy}
        error={actionError}
        readOnly={!canManage}
        onOpenBankFeed={canManage ? openBankFeed : undefined}
        onClose={() => {
          setOpen(false);
          setActionError(null);
        }}
        onSave={async (draft: AccountDraft) => {
          const ok = await run(() => (editing ? finances.updateAccount(editing.id, draft) : finances.createAccount(draft)));
          if (ok) setOpen(false);
        }}
        onDelete={
          editing && canDelete
            ? async () => {
                const ok = await run(() => finances.deleteAccount(editing.id));
                if (ok) setOpen(false);
              }
            : undefined
        }
      />
      <BankFeedSheet
        visible={bankFeedOpen}
        feeds={bankFeed.feeds}
        accounts={bankFeed.accounts}
        inboxCount={0}
        userId={bankFeed.userId}
        canManage={canManage}
        busy={feedBusy}
        error={actionError}
        purpose="assets"
        onClose={() => {
          setBankFeedOpen(false);
          setActionError(null);
        }}
        onConnect={async (startDate) => {
          if (!budgetId) {
            setActionError('Set up Budget first, then connect a bank.');
            return;
          }
          await runFeed(() => bankFeed.connect(budgetId, startDate));
        }}
        onSync={async () => {
          await runFeed(async () => {
            await bankFeed.sync();
          });
        }}
        onDisconnect={async (feed) => {
          await runFeed(() => bankFeed.stopAssetsTracking(feed.id));
        }}
        onToggleAccount={async (account) => {
          await runFeed(() => bankFeed.setAssetsAccountEnabled(account.id, !account.assetsEnabled));
        }}
      />
    </>
  );
}

function AccountGroup({
  title,
  total,
  accounts,
  currency,
  linkedIds,
  onOpen,
  empty,
}: {
  title: string;
  total: string;
  accounts: FinanceAccount[];
  currency: string;
  linkedIds: Set<string>;
  onOpen: (account: FinanceAccount) => void;
  empty?: string;
}) {
  return (
    <View style={styles.group}>
      <View style={styles.groupHead}>
        <Text style={styles.groupTitle}>{title}</Text>
        <Text style={styles.groupTotal}>{total}</Text>
      </View>
      {accounts.length === 0 ? (
        <Text style={styles.empty}>{empty ?? 'None yet.'}</Text>
      ) : (
        accounts.map((account) => (
          <Pressable key={account.id} onPress={() => onOpen(account)} style={styles.row}>
            <View style={styles.rowCopy}>
              <Text style={styles.name}>{account.name}</Text>
              <Text style={styles.meta}>
                {accountKindLabel(account.kind)}
                {account.institution ? ` · ${account.institution}` : ''}
                {linkedIds.has(account.id) ? ' · Bank feed' : ''}
              </Text>
            </View>
            <Text style={styles.value}>{formatMoney(account.value, currency)}</Text>
          </Pressable>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { color: colors.textDim, fontSize: 13, lineHeight: 18 },
  group: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 8,
  },
  groupHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  groupTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  groupTotal: { color: colors.accent, fontSize: 15, fontWeight: '800' },
  empty: { color: colors.textDim, fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rowCopy: { flex: 1, minWidth: 0 },
  name: { color: colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  value: { color: colors.text, fontSize: 15, fontWeight: '800' },
});
