import type { Href } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';

import { SubnavTabs } from '@/src/features/shell/SubnavTabs';
import { colors, radius } from '@/src/features/shell/theme';
import { useListsBack } from '@/src/features/stash/ListsBackContext';

const TABS = [
  { href: '/lists' as Href, label: 'Lists', match: (p: string) => p === '/lists' },
  { href: '/lists/wishlists' as Href, label: 'Wishlists', match: (p: string) => p.startsWith('/lists/wishlists') },
  { href: '/lists/watchlist' as Href, label: 'Watchlist', match: (p: string) => p.startsWith('/lists/watchlist') },
  { href: '/lists/readlist' as Href, label: 'Readlist', match: (p: string) => p.startsWith('/lists/readlist') },
  { href: '/lists/saves' as Href, label: 'Saves', match: (p: string) => p.startsWith('/lists/saves') },
  { href: '/lists/reader' as Href, label: 'Reader', match: (p: string) => p.startsWith('/lists/reader') },
];

export function StashSubnav() {
  const back = useListsBack();

  return (
    <SubnavTabs
      title="Lists"
      tabs={TABS}
      accessory={
        back ? (
          <Pressable
            onPress={back.onPress}
            accessibilityRole="button"
            accessibilityLabel={`Back to ${back.label}`}
            hitSlop={6}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}>
            <Text style={styles.backChevron}>←</Text>
            <Text style={styles.backLabel} numberOfLines={1}>
              {back.label}
            </Text>
          </Pressable>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    maxWidth: 140,
    paddingHorizontal: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
  },
  backChevron: { color: colors.accent, fontSize: 14, fontWeight: '800' },
  backLabel: { color: colors.accent, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  pressed: { opacity: 0.85 },
});
