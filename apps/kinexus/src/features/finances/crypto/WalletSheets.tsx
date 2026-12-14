import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  cryptoChain,
  detectCryptoChains,
  formatMoney,
  shortWalletAddress,
  walletBalanceValue,
  type FinanceCryptoWallet,
  type FinanceCryptoWalletBalance,
} from '@kinexus/domain';

import type { WalletDraft } from '@/src/features/finances/crypto/use-crypto-wallets';
import { Btn, Field, Pill } from '@/src/features/household/ui';
import { Sheet } from '@/src/features/meals/meals-kit';
import { colors, space } from '@/src/features/shell/theme';

export function AddWalletSheet({
  visible,
  busy,
  error,
  onClose,
  onSave,
}: {
  visible: boolean;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSave: (draft: WalletDraft) => Promise<void>;
}) {
  const [address, setAddress] = useState('');
  const [label, setLabel] = useState('');
  const [chains, setChains] = useState<string[]>([]);
  const detected = useMemo(() => detectCryptoChains(address), [address]);

  useEffect(() => {
    if (!visible) return;
    setAddress('');
    setLabel('');
    setChains([]);
  }, [visible]);

  // Default to the most likely chain whenever the guess changes.
  useEffect(() => {
    setChains((prev) => {
      const kept = prev.filter((c) => (detected as string[]).includes(c));
      return kept.length > 0 ? kept : detected.slice(0, 1);
    });
  }, [detected]);

  const toggle = (id: string) =>
    setChains((prev) => (prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]));

  return (
    <Sheet visible={visible} title="Add wallet" onClose={onClose}>
      <View style={styles.stack}>
        <Field
          label="Address"
          value={address}
          onChangeText={setAddress}
          placeholder="Public address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        {address.trim() && detected.length === 0 ? <Text style={styles.error}>Unrecognised address</Text> : null}
        {detected.length > 1 ? (
          <View style={styles.pills}>
            {detected.map((id) => (
              <Pill key={id} label={cryptoChain(id)?.label ?? id} active={chains.includes(id)} onPress={() => toggle(id)} />
            ))}
          </View>
        ) : detected.length === 1 ? (
          <View style={styles.pills}>
            <Pill label={cryptoChain(detected[0])?.label ?? detected[0]!} active />
          </View>
        ) : null}
        <Field label="Label" value={label} onChangeText={setLabel} placeholder="Optional" />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Btn
          label="Add wallet"
          onPress={() => void onSave({ address, chains, label })}
          busy={busy}
          disabled={chains.length === 0}
        />
      </View>
    </Sheet>
  );
}

export function WalletDetailSheet({
  wallet,
  balances,
  currency,
  canManage,
  busy,
  error,
  onClose,
  onSync,
  onRemove,
  onRename,
  onToggleHidden,
}: {
  wallet: FinanceCryptoWallet | null;
  balances: FinanceCryptoWalletBalance[];
  currency: string;
  canManage: boolean;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSync: () => Promise<void>;
  onRemove: () => Promise<void>;
  onRename: (label: string) => Promise<void>;
  onToggleHidden: (balance: FinanceCryptoWalletBalance) => Promise<void>;
}) {
  const chain = cryptoChain(wallet?.chain);
  const [label, setLabel] = useState('');
  useEffect(() => {
    setLabel(wallet?.label ?? '');
  }, [wallet?.id, wallet?.label]);
  const labelChanged = label.trim() !== (wallet?.label ?? '');
  const sorted = [...balances].sort((a, b) => walletBalanceValue(b) - walletBalanceValue(a));
  return (
    <Sheet visible={Boolean(wallet)} title={wallet?.label || chain?.label || 'Wallet'} onClose={onClose}>
      {wallet ? (
        <View style={styles.stack}>
          <Text style={styles.meta} selectable>
            {chain?.label} · {wallet.address}
          </Text>
          {wallet.lastError ? <Text style={styles.error}>{wallet.lastError}</Text> : null}
          {canManage ? (
            <View style={styles.renameRow}>
              <View style={styles.renameField}>
                <Field label="Name" value={label} onChangeText={setLabel} placeholder={shortWalletAddress(wallet.address)} />
              </View>
              {labelChanged ? <Btn label="Save" onPress={() => void onRename(label)} disabled={busy} /> : null}
            </View>
          ) : null}
          <View>
            {sorted.map((balance, index) => (
              <Pressable
                key={balance.id}
                disabled={!canManage || busy}
                onPress={() => void onToggleHidden(balance)}
                style={[styles.row, index === 0 && styles.rowFirst, balance.hidden && styles.rowHidden]}>
                <View style={styles.rowCopy}>
                  <Text style={styles.symbol}>{balance.symbol}</Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {formatUnits(balance.units)}
                    {balance.hidden ? ' · hidden' : ''}
                  </Text>
                </View>
                <Text style={styles.value}>
                  {balance.lastPrice != null ? formatMoney(walletBalanceValue(balance), currency) : '—'}
                </Text>
              </Pressable>
            ))}
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {canManage ? (
            <>
              <Btn label={busy ? 'Syncing…' : 'Sync now'} variant="secondary" onPress={() => void onSync()} disabled={busy} />
              <Btn label="Remove wallet" variant="danger" onPress={() => void onRemove()} disabled={busy} />
            </>
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}

export function walletTitle(wallet: FinanceCryptoWallet): string {
  return wallet.label || shortWalletAddress(wallet.address);
}

export function formatUnits(units: number): string {
  if (units === 0) return '0';
  if (units >= 1000) return units.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return units.toLocaleString(undefined, { maximumSignificantDigits: 6 });
}

const styles = StyleSheet.create({
  stack: { gap: space.md, paddingBottom: space.lg },
  renameRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  renameField: { flex: 1 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  error: { color: colors.danger, fontSize: 13 },
  meta: { color: colors.textDim, fontSize: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rowFirst: { borderTopWidth: 0 },
  rowHidden: { opacity: 0.45 },
  rowCopy: { flex: 1, minWidth: 0 },
  symbol: { color: colors.text, fontSize: 15, fontWeight: '800' },
  value: { color: colors.text, fontSize: 15, fontWeight: '800' },
});
