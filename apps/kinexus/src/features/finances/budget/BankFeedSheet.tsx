import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  bankFeedFreshness,
  bankFeedStatusLabel,
  type BankFeed,
  type BankFeedAccount,
} from '@kinexus/domain';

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
  onClose,
  onConnect,
  onSync,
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
  onClose: () => void;
  onConnect: () => Promise<void>;
  onSync: () => Promise<void>;
  onDisconnect: (feed: BankFeed) => Promise<void>;
  onToggleAccount: (account: BankFeedAccount) => Promise<void>;
  onReview: () => void;
}) {
  const myFeed = feeds.find((feed) => feed.connectedBy === userId) ?? null;
  const anyActive = feeds.some((feed) => feed.status === 'active');

  return (
    <Sheet visible={visible} title="Bank feed" onClose={onClose}>
      <View style={styles.stack}>
        <Text style={styles.copy}>
          Connect your bank through OpenFeed (Australia’s Consumer Data Right). New transactions arrive about every 4
          hours for you to sort into budget categories. Kinexus only gets read access — it can’t move money.
        </Text>

        {inboxCount > 0 ? (
          <Pressable style={styles.inbox} onPress={onReview}>
            <Text style={styles.inboxTitle}>
              {inboxCount} bank transaction{inboxCount === 1 ? '' : 's'} to sort
            </Text>
            <Text style={styles.inboxMeta}>Review and pick a category for each</Text>
          </Pressable>
        ) : anyActive ? (
          <Text style={styles.meta}>All caught up — nothing waiting to sort.</Text>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {feeds.map((feed) => {
          const mine = feed.connectedBy === userId;
          const feedAccounts = accounts.filter((account) => account.feedId === feed.id);
          const problem = feed.status !== 'active' && feed.status !== 'pending';
          return (
            <View key={feed.id} style={[styles.card, problem && styles.cardWarn]}>
              <View style={styles.cardHead}>
                <Text style={styles.name}>{mine ? 'Your bank connection' : 'Household member’s bank'}</Text>
                <Text style={[styles.status, problem && styles.statusWarn]}>{bankFeedStatusLabel(feed.status)}</Text>
              </View>
              {feed.status === 'active' ? <Text style={styles.meta}>{bankFeedFreshness(feed.lastSyncedAt)}</Text> : null}
              {feed.statusDetail ? <Text style={styles.meta}>{feed.statusDetail}</Text> : null}
              {feed.lastSyncError ? <Text style={styles.error}>Last check failed: {feed.lastSyncError}</Text> : null}

              {feedAccounts.length > 0 ? (
                <View style={styles.accounts}>
                  {feedAccounts.map((account) => (
                    <Pressable
                      key={account.id}
                      style={[styles.account, account.enabled && styles.accountOn]}
                      disabled={!canManage || busy}
                      onPress={() => void onToggleAccount(account)}>
                      <Text style={[styles.accountName, !account.enabled && styles.accountOff]}>
                        {account.enabled ? '✓ ' : ''}
                        {account.displayName}
                        {account.maskedNumber ? ` ${account.maskedNumber}` : ''}
                      </Text>
                      {account.providerName ? <Text style={styles.meta}>{account.providerName}</Text> : null}
                    </Pressable>
                  ))}
                  {canManage ? <Text style={styles.meta}>Tap an account to include or skip it.</Text> : null}
                </View>
              ) : null}

              <View style={styles.actions}>
                {mine && feed.status !== 'active' ? (
                  <Btn label="Reconnect" onPress={() => void onConnect()} busy={busy} />
                ) : null}
                {mine && feed.status === 'active' ? (
                  <Btn label="Change shared accounts" variant="secondary" onPress={() => void onConnect()} busy={busy} />
                ) : null}
                {mine || canManage ? (
                  <Btn label="Disconnect" variant="secondary" onPress={() => void onDisconnect(feed)} busy={busy} />
                ) : null}
              </View>
            </View>
          );
        })}

        <View style={styles.actions}>
          {!myFeed ? <Btn label="Connect my bank" onPress={() => void onConnect()} busy={busy} /> : null}
          {anyActive ? (
            <Btn label="Check for new transactions" variant="secondary" onPress={() => void onSync()} busy={busy} />
          ) : null}
        </View>
        {anyActive ? (
          <Text style={styles.meta}>
            Banks share data with OpenFeed about every 4 hours, so very recent purchases can take a while to appear.
            Pending transactions show up once they’ve cleared.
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
