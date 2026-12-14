import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  canEditFinanceRecords,
  canManageFinances,
  cryptoChain,
  cryptoHoldingMarketValue,
  cryptoPortfolioTotals,
  formatMoney,
  walletBalancesTotal,
  type FinanceCryptoHolding,
  type FinanceCryptoWallet,
} from '@kinexus/domain';

import { Btn, ErrorText } from '@/src/features/household/ui';
import { FinancesChrome } from '@/src/features/finances/FinancesShared';
import { CryptoHoldingSheet } from '@/src/features/finances/sheets';
import { AddWalletSheet, WalletDetailSheet, walletTitle } from '@/src/features/finances/crypto/WalletSheets';
import { useCryptoWallets } from '@/src/features/finances/crypto/use-crypto-wallets';
import {
  actionErrorMessage,
  useFinancesSync,
  type CryptoHoldingDraft,
} from '@/src/features/finances/use-finances-sync';
import { EmptyState, LoadingState } from '@/src/features/shell/states';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useHousehold } from '@/src/lib/household';

export function CryptoScreen() {
  const { mode } = useExperienceMode();
  const { role } = useHousehold();
  const finances = useFinancesSync();
  const canDelete = canManageFinances(role);
  const canManage = canEditFinanceRecords(role);
  const desktop = mode === 'desktop';
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceCryptoHolding | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const crypto = useCryptoWallets();
  const [addWalletOpen, setAddWalletOpen] = useState(false);
  const [openWalletId, setOpenWalletId] = useState<string | null>(null);
  const openWallet = crypto.wallets.find((w) => w.id === openWalletId) ?? null;
  const walletValues = useMemo(() => {
    const map = new Map<string, number>();
    for (const wallet of crypto.wallets) {
      map.set(wallet.id, walletBalancesTotal(crypto.balances.filter((b) => b.walletId === wallet.id)));
    }
    return map;
  }, [crypto.balances, crypto.wallets]);
  const sortedWallets = useMemo(
    () => [...crypto.wallets].sort((a, b) => (walletValues.get(b.id) ?? 0) - (walletValues.get(a.id) ?? 0)),
    [crypto.wallets, walletValues],
  );

  const totals = useMemo(() => cryptoPortfolioTotals(finances.cryptoHoldings), [finances.cryptoHoldings]);
  const sorted = useMemo(
    () =>
      [...finances.cryptoHoldings].sort((a, b) => {
        const valueDiff = cryptoHoldingMarketValue(b) - cryptoHoldingMarketValue(a);
        if (valueDiff !== 0) return valueDiff;
        return a.symbol.localeCompare(b.symbol);
      }),
    [finances.cryptoHoldings],
  );

  const hasAnything = sorted.length > 0 || crypto.wallets.length > 0;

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

  if ((finances.loading || crypto.loading) && finances.cryptoHoldings.length === 0 && crypto.wallets.length === 0) {
    return <LoadingState label="Loading crypto…" />;
  }

  return (
    <>
      <FinancesChrome
        desktop={desktop}
        kicker="Coins"
        title="Crypto">
        <ErrorText
          message={
            finances.error || crypto.error ? actionErrorMessage(finances.error ?? crypto.error) : actionError
          }
        />
        <View style={styles.summary}>
          <Text style={styles.summaryLabel}>Crypto value</Text>
          <Text style={styles.summaryValue}>{formatMoney(totals.marketValue + crypto.total, finances.currency)}</Text>
          <Text style={styles.meta}>
            Cost {formatMoney(totals.cost, finances.currency)}
            {totals.cost > 0 ? ` · ${totals.gain >= 0 ? '+' : ''}${formatMoney(totals.gain, finances.currency)}` : ''}
          </Text>
        </View>
        {canManage ? (
          <View style={styles.actions}>
            <Btn
              label="Add holding"
              onPress={() => {
                setEditing(null);
                setSheetOpen(true);
              }}
              disabled={!finances.online}
            />
            <Btn
              label="Add wallet"
              variant="secondary"
              onPress={() => {
                setActionError(null);
                setAddWalletOpen(true);
              }}
              disabled={!finances.online}
            />
            {hasAnything ? (
              <Btn
                label={busy ? 'Refreshing…' : 'Refresh'}
                variant="secondary"
                onPress={() =>
                  void run(async () => {
                    if (finances.cryptoHoldings.length > 0) await finances.refreshCryptoQuotes();
                    if (crypto.wallets.length > 0) await crypto.syncWallets();
                  })
                }
                disabled={!finances.online || busy}
              />
            ) : null}
          </View>
        ) : null}
        {sortedWallets.length > 0 ? (
          <View style={styles.card}>
            {sortedWallets.map((wallet: FinanceCryptoWallet, index) => (
              <Pressable
                key={wallet.id}
                onPress={() => {
                  setActionError(null);
                  setOpenWalletId(wallet.id);
                }}
                style={[styles.row, index === 0 && styles.rowFirst]}>
                <View style={styles.rowCopy}>
                  <Text style={styles.symbol} numberOfLines={1}>
                    {walletTitle(wallet)}
                  </Text>
                  <Text style={[styles.meta, wallet.lastError ? styles.metaError : null]} numberOfLines={1}>
                    {cryptoChain(wallet.chain)?.label ?? wallet.chain}
                    {wallet.lastError ? ' · sync failed' : wallet.lastSyncedAt ? '' : ' · syncing…'}
                  </Text>
                </View>
                <Text style={styles.value}>{formatMoney(walletValues.get(wallet.id) ?? 0, finances.currency)}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {!hasAnything ? (
          <EmptyState
            title="No crypto yet"
            body={
              canManage
                ? 'Add a wallet address or enter coins by hand.'
                : 'Ask a household admin to add the family’s crypto holdings.'
            }>
            {canManage ? (
              <Btn
                label="Add holding"
                onPress={() => {
                  setEditing(null);
                  setSheetOpen(true);
                }}
                disabled={!finances.online}
              />
            ) : null}
          </EmptyState>
        ) : sorted.length === 0 ? null : (
          <View style={styles.card}>
            {sorted.map((holding, index) => (
              <Pressable
                key={holding.id}
                onPress={() => {
                  if (!canManage) return;
                  setEditing(holding);
                  setSheetOpen(true);
                }}
                style={[styles.row, index === 0 && styles.rowFirst]}>
                <View style={styles.rowCopy}>
                  <Text style={styles.symbol}>{holding.symbol}</Text>
                  <Text style={styles.meta}>
                    {holding.name || 'Crypto'} · {holding.units} units
                  </Text>
                </View>
                <View style={styles.rowValue}>
                  <Text style={styles.value}>{formatMoney(cryptoHoldingMarketValue(holding), finances.currency)}</Text>
                  <Text style={styles.meta}>
                    {holding.lastPrice != null
                      ? formatMoney(holding.lastPrice, finances.currency)
                      : 'Unpriced'}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </FinancesChrome>
      <AddWalletSheet
        visible={addWalletOpen}
        busy={busy}
        error={actionError}
        onClose={() => {
          setAddWalletOpen(false);
          setActionError(null);
        }}
        onSave={async (draft) => {
          const ok = await run(() => crypto.addWallets(draft));
          if (ok) setAddWalletOpen(false);
        }}
      />
      <WalletDetailSheet
        wallet={openWallet}
        balances={openWallet ? crypto.balances.filter((b) => b.walletId === openWallet.id) : []}
        currency={finances.currency}
        canManage={canManage}
        busy={busy}
        error={actionError}
        onClose={() => {
          setOpenWalletId(null);
          setActionError(null);
        }}
        onSync={async () => {
          if (openWallet) await run(() => crypto.syncWallets([openWallet.id]));
        }}
        onRemove={async () => {
          if (!openWallet) return;
          const ok = await run(() => crypto.removeWallet(openWallet.id));
          if (ok) setOpenWalletId(null);
        }}
        onRename={async (label) => {
          if (openWallet) await run(() => crypto.renameWallet(openWallet, label));
        }}
        onToggleHidden={async (balance) => {
          await run(() => crypto.setBalanceHidden(balance.id, !balance.hidden));
        }}
      />
      <CryptoHoldingSheet
        visible={sheetOpen}
        holding={editing}
        busy={busy}
        error={actionError}
        readOnly={!canManage}
        onClose={() => {
          setSheetOpen(false);
          setActionError(null);
        }}
        onSave={async (draft: CryptoHoldingDraft) => {
          const ok = await run(async () => {
            if (editing) await finances.updateCryptoHolding(editing.id, draft);
            else await finances.createCryptoHolding(draft);
            try {
              await finances.refreshCryptoQuotes([draft.symbol]);
            } catch {
              // Holding is saved even if the quote feed is down.
            }
          });
          if (ok) setSheetOpen(false);
        }}
        onDelete={
          editing && canDelete
            ? async () => {
                const ok = await run(() => finances.deleteCryptoHolding(editing.id));
                if (ok) setSheetOpen(false);
              }
            : undefined
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  summary: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 4,
  },
  summaryLabel: { color: colors.accent, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' },
  summaryValue: { color: colors.text, fontSize: 28, fontWeight: '800' },
  meta: { color: colors.textDim, fontSize: 12 },
  metaError: { color: colors.danger },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rowFirst: { borderTopWidth: 0 },
  rowCopy: { flex: 1, minWidth: 0 },
  symbol: { color: colors.text, fontSize: 15, fontWeight: '800' },
  rowValue: { alignItems: 'flex-end' },
  value: { color: colors.text, fontSize: 15, fontWeight: '800' },
});
