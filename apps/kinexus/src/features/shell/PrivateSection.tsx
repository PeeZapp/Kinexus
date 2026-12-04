import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '@/src/features/shell/theme';

/**
 * Renders shared cards as usual, then tucks private ones into a collapsed
 * "Private" section the owner can expand.
 */
export function PrivateSplit<T extends { isPrivate?: boolean }>({
  items,
  render,
}: {
  items: readonly T[];
  render: (items: T[]) => ReactNode;
}) {
  const shared = items.filter((item) => !item.isPrivate);
  const hidden = items.filter((item) => item.isPrivate);
  return (
    <>
      {shared.length > 0 ? render(shared) : null}
      {hidden.length > 0 ? <PrivateSection count={hidden.length}>{render(hidden)}</PrivateSection> : null}
    </>
  );
}

export function PrivateSection({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Private, ${count}`}
        style={({ pressed }) => [styles.head, pressed && styles.headPressed]}>
        <Text style={styles.chevron}>{open ? '▾' : '▸'}</Text>
        <Text style={styles.label}>🔒 Private</Text>
        <Text style={styles.count}>{count}</Text>
      </Pressable>
      {open ? children : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
  },
  headPressed: { opacity: 0.86 },
  chevron: { color: colors.textMuted, fontSize: 16, fontWeight: '700', width: 14 },
  label: { color: colors.text, fontSize: 15, fontWeight: '800', flex: 1 },
  count: { color: colors.textDim, fontSize: 13, fontWeight: '700' },
});
