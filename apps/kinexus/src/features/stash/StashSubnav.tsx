import { Pressable, StyleSheet, Text } from 'react-native';

import { toSubnavTabs } from '@/src/features/shell/module-pages';
import { SubnavTabs } from '@/src/features/shell/SubnavTabs';
import { colors, radius } from '@/src/features/shell/theme';
import { useListsBack } from '@/src/features/stash/ListsBackContext';
import { useModulePrefs } from '@/src/lib/use-module-prefs';

export function StashSubnav() {
  const back = useListsBack();
  const { pagePrefs } = useModulePrefs();
  const tabs = toSubnavTabs('lists', pagePrefs);

  return (
    <SubnavTabs
      title="Lists"
      tabs={tabs}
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
