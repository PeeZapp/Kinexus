import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ErrorText } from '@/src/features/household/ui';
import { colors, radius } from '@/src/features/shell/theme';

/** Preferred grocery chain picker. In-app trolley fill / extension is paused (see ROADMAP). */
export function ShoppingBot({
  chains,
  preferredChainId,
  canChooseShop,
  online,
  onPrefer,
}: {
  householdId: string;
  weekStart: string;
  chains: readonly { id: string; name: string }[];
  preferredChainId: string | null;
  canChooseShop: boolean;
  online: boolean;
  onPrefer: (chainId: string) => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (chains.length === 0) return null;

  async function choose(chainId: string) {
    setError(null);
    setBusy(true);
    try {
      await onPrefer(chainId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that shop.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.shops}>
        {chains.map((chain) => {
          const selected = chain.id === preferredChainId;
          return (
            <Pressable
              key={chain.id}
              disabled={!online || !canChooseShop || busy}
              onPress={() => void choose(chain.id)}
              style={[styles.shop, selected && styles.shopOn]}>
              <Text style={[styles.shopText, selected && styles.shopTextOn]}>{chain.name}</Text>
            </Pressable>
          );
        })}
      </View>
      <ErrorText message={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  shops: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  shop: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  shopOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  shopText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  shopTextOn: { color: colors.accent },
});
