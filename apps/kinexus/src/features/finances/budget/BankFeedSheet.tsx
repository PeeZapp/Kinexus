import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  BANK_FEED_MAX_YEARS_BACK,
  bankFeedFreshness,
  bankFeedRangeError,
  bankFeedStartDateError,
  bankFeedStatusLabel,
  defaultBankFeedStartDate,
  formatBankFeedDate,
  isCardAccount,
  type BankFeed,
  type BankFeedAccount,
} from '@kinexus/domain';

import { IsoDatePicker } from '@/src/features/household/IsoDatePicker';
import { Btn } from '@/src/features/household/ui';
import { Sheet } from '@/src/features/meals/meals-kit';
import { colors, radius, space } from '@/src/features/shell/theme';

export function BankFeedSheet({
  visible,
  feeds,
  accounts,
  inboxCount,
  userId,
  canManage,
  busy,
  error,
  purpose = 'budget',
  onClose,
  onConnect,
  onSync,
  onPull,
  onDisconnect,
  onToggleAccount,
  onReview,
}: {
  visible: boolean;
  feeds: readonly BankFeed[];
  accounts: readonly BankFeedAccount[];
  inboxCount: number;
  userId: string | null;
  canManage: boolean;
  busy?: boolean;
  error?: string | null;
  /** Assets: savings balances only. Budget: transactions, pull, and allocate. */
  purpose?: 'budget' | 'assets';
  onClose: () => void;
  /** startDate is only sent for a new connection or a reconnect, not for changing shared accounts. */
  onConnect: (startDate?: string) => Promise<void>;
  onSync: () => Promise<void>;
  /** Resolves true when the pull worked (the form then closes). Budget only. */
  onPull?: (from: string, to: string) => Promise<boolean>;
  onDisconnect: (feed: BankFeed) => Promise<void>;
  onToggleAccount: (account: BankFeedAccount) => Promise<void>;
  /** Budget only — open the txn inbox. */
  onReview?: () => void;
}) {
  const forAssets = purpose === 'assets';
  const myFeed = feeds.find((feed) => feed.connectedBy === userId) ?? null;
  const anyActive = feeds.some((feed) => feed.status === 'active');
  const thisYear = new Date().getFullYear();
  const minYear = thisYear - BANK_FEED_MAX_YEARS_BACK;
  const visibleAccounts = useMemo(
    () => (forAssets ? accounts.filter((account) => !isCardAccount(account.productCategory)) : accounts),
    [accounts, forAssets],
  );

  const [mode, setMode] = useState<'idle' | 'connect' | 'pull'>('idle');
  const [startDate, setStartDate] = useState<string | null>(null);
  const [pullFrom, setPullFrom] = useState<string | null>(null);
  const [pullTo, setPullTo] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setMode('idle');
      setFormError(null);
    }
  }, [visible]);

  const openConnect = () => {
    if (forAssets) {
      void onConnect(defaultBankFeedStartDate());
      return;
    }
    setStartDate(myFeed?.syncStartDate ?? defaultBankFeedStartDate());
    setFormError(null);
    setMode('connect');
  };

  const openPull = () => {
    const today = new Date().toISOString().slice(0, 10);
    setPullFrom(defaultBankFeedStartDate());
    setPullTo(today);
    setFormError(null);
    setMode('pull');
  };

  const submitConnect = async () => {
    const problem = bankFeedStartDateError(startDate);
    if (problem || !startDate) {
      setFormError(problem ?? 'Pick a start date');
      return;
    }
    setFormError(null);
    await onConnect(startDate);
  };

  const submitPull = async () => {
    if (!onPull) return;
    const problem = bankFeedRangeError(pullFrom, pullTo);
    if (problem || !pullFrom || !pullTo) {
      setFormError(problem ?? 'Pick both dates');
      return;
    }
    setFormError(null);
    if (await onPull(pullFrom, pullTo)) setMode('idle');
  };

  if (!forAssets && mode === 'connect') {
    return (
      <Sheet visible={visible} title="Connect my bank" onClose={onClose}>
        <View style={styles.stack}>
          <Text style={styles.copy}>
            Pick the first day you want bank transactions from. Kinexus brings in everything from this date onwards,
            then keeps checking for new ones. You only set this once.
          </Text>
          <IsoDatePicker
            label="Bring in transactions from"
            value={startDate}
            onChange={setStartDate}
            minYear={minYear}
            maxYear={thisYear}
            yearOrder="desc"
          />
          <Text style={styles.meta}>
            Need older transactions later? Use “Pull transactions” on the Bank feed screen.
          </Text>
          {formError ? <Text style={styles.error}>{formError}</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Btn label="Continue to OpenFeed" onPress={() => void submitConnect()} busy={busy} />
            <Btn label="Back" variant="secondary" onPress={() => setMode('idle')} disabled={busy} />
          </View>
        </View>
      </Sheet>
    );
  }

  if (!forAssets && mode === 'pull') {
    return (
      <Sheet visible={visible} title="Pull transactions" onClose={onClose}>
        <View style={styles.stack}>
          <Text style={styles.copy}>
            Pick a From date and a To date. Kinexus fetches every bank transaction between them from all your shared
            accounts. Anything already in your list is skipped automatically.
          </Text>
          <IsoDatePicker
            label="From"
            value={pullFrom}
            onChange={setPullFrom}
            minYear={minYear}
            maxYear={thisYear}
            yearOrder="desc"
          />
          <IsoDatePicker
            label="To"
            value={pullTo}
            onChange={setPullTo}
            minYear={minYear}
            maxYear={thisYear}
            yearOrder="desc"
          />
          <Text style={styles.meta}>You can pull up to 2 years at a time.</Text>
          {formError ? <Text style={styles.error}>{formError}</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <Btn label="Pull transactions" onPress={() => void submitPull()} busy={busy} />
            <Btn label="Back" variant="secondary" onPress={() => setMode('idle')} disabled={busy} />
          </View>
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet visible={visible} title={forAssets ? 'Bank balances' : 'Bank feed'} onClose={onClose}>
      <View style={styles.stack}>
        <Text style={styles.copy}>
          {forAssets
            ? 'Connect your bank once. Turn on a savings account to track it on Assets — balances refresh automatically each day. Read-only; Kinexus can’t move money.'
            : 'Connect your bank through OpenFeed (Australia’s Consumer Data Right). New transactions arrive about every 4 hours for you to sort into budget categories. Kinexus only gets read access — it can’t move money.'}
        </Text>

        {!forAssets && inboxCount > 0 && onReview ? (
          <Pressable style={styles.inbox} onPress={onReview}>
            <Text style={styles.inboxTitle}>
              {inboxCount} bank transaction{inboxCount === 1 ? '' : 's'} to sort
            </Text>
            <Text style={styles.inboxMeta}>Review and pick a category for each</Text>
          </Pressable>
        ) : null}
        {!forAssets && inboxCount === 0 && anyActive ? (
          <Text style={styles.meta}>All caught up — nothing waiting to sort.</Text>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {feeds.map((feed) => {
          const mine = feed.connectedBy === userId;
          const feedAccounts = visibleAccounts.filter((account) => account.feedId === feed.id);
          const problem = feed.status !== 'active' && feed.status !== 'pending';
          return (
            <View key={feed.id} style={[styles.card, problem && styles.cardWarn]}>
              <View style={styles.cardHead}>
                <Text style={styles.name}>{mine ? 'Your bank connection' : 'Household member’s bank'}</Text>
                <Text style={[styles.status, problem && styles.statusWarn]}>{bankFeedStatusLabel(feed.status)}</Text>
              </View>
              {feed.status === 'active' ? <Text style={styles.meta}>{bankFeedFreshness(feed.lastSyncedAt)}</Text> : null}
              {!forAssets && feed.syncStartDate ? (
                <Text style={styles.meta}>Transactions from {formatBankFeedDate(feed.syncStartDate)}</Text>
              ) : null}
              {feed.statusDetail ? <Text style={styles.meta}>{feed.statusDetail}</Text> : null}
              {feed.lastSyncError ? <Text style={styles.error}>Last check failed: {feed.lastSyncError}</Text> : null}

              {feedAccounts.length > 0 ? (
                <View style={styles.accounts}>
                  {feedAccounts.map((account) => {
                    const on = forAssets ? account.assetsEnabled : account.enabled;
                    return (
                      <Pressable
                        key={account.id}
                        style={[styles.account, on && styles.accountOn]}
                        disabled={!canManage || busy}
                        onPress={() => void onToggleAccount(account)}>
                        <Text style={[styles.accountName, !on && styles.accountOff]}>
                          {on ? '✓ ' : ''}
                          {account.displayName}
                          {account.maskedNumber ? ` ${account.maskedNumber}` : ''}
                        </Text>
                        {account.providerName ? <Text style={styles.meta}>{account.providerName}</Text> : null}
                        {forAssets && on ? (
                          <Text style={styles.meta}>
                            {account.balance != null
                              ? `On Assets · ${account.balance.toLocaleString('en-AU', { style: 'currency', currency: 'AUD' })}`
                              : account.financeAccountId
                                ? 'On Assets · waiting for balance'
                                : 'Will show on Assets'}
                          </Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                  {canManage ? (
                    <Text style={styles.meta}>
                      {forAssets
                        ? 'Tap a savings account to track its balance on Assets.'
                        : 'Tap an account to include or skip it.'}
                    </Text>
                  ) : null}
                </View>
              ) : forAssets && anyActive ? (
                <Text style={styles.meta}>No savings accounts shared yet. Change shared accounts at your bank.</Text>
              ) : null}

              <View style={styles.actions}>
                {mine && feed.status !== 'active' ? (
                  <Btn label="Reconnect" onPress={openConnect} busy={busy} />
                ) : null}
                {mine && feed.status === 'active' ? (
                  <Btn label="Change shared accounts" variant="secondary" onPress={() => void onConnect()} busy={busy} />
                ) : null}
                {mine || canManage ? (
                  <Btn
                    label={forAssets ? 'Stop tracking' : 'Disconnect'}
                    variant="secondary"
                    onPress={() => void onDisconnect(feed)}
                    busy={busy}
                  />
                ) : null}
              </View>
            </View>
          );
        })}

        <View style={styles.actions}>
          {!myFeed ? <Btn label="Connect my bank" onPress={openConnect} busy={busy} /> : null}
          {anyActive ? (
            <Btn
              label={forAssets ? 'Refresh balances' : 'Check for new transactions'}
              variant="secondary"
              onPress={() => void onSync()}
              busy={busy}
            />
          ) : null}
          {!forAssets && anyActive && canManage && onPull ? (
            <Btn label="Pull transactions" variant="secondary" onPress={openPull} busy={busy} />
          ) : null}
        </View>
        {anyActive ? (
          <Text style={styles.meta}>
            {forAssets
              ? 'Balances refresh from your bank about every day. Tap Refresh if you need the latest figure now.'
              : 'Banks share data with OpenFeed about every 4 hours, so very recent purchases can take a while to appear. Pending transactions show up once they’ve cleared.'}
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.md },
  copy: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  meta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  error: { color: colors.danger, fontSize: 13 },
  inbox: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
    padding: space.md,
    gap: 2,
  },
  inboxTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  inboxMeta: { color: colors.textMuted, fontSize: 12 },
  card: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: space.xs,
    backgroundColor: colors.bgCard,
  },
  cardWarn: { borderColor: colors.danger, backgroundColor: colors.dangerBg },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm, alignItems: 'baseline' },
  name: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '600' },
  status: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  statusWarn: { color: colors.danger },
  accounts: { gap: space.xs, marginTop: space.xs },
  account: {
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  accountOn: { borderColor: colors.accent },
  accountName: { color: colors.text, fontSize: 14, fontWeight: '600' },
  accountOff: { color: colors.textMuted, fontWeight: '400' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
});
