import { Link, usePathname, useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppModal } from '@/src/features/shell/AppModal';
import { ModuleGlyph } from '@/src/features/shell/ModuleGlyph';
import {
  isModulePathActive,
  moreModules,
  moduleFromPath,
  primaryModules,
  SETTINGS_HREF,
  SETTINGS_PATH,
  type AppModule,
} from '@/src/features/shell/modules';
import { colors, radius } from '@/src/features/shell/theme';
import { useHousehold } from '@/src/lib/household';
import { useModulePrefs } from '@/src/lib/use-module-prefs';

/** Nutrition is available; defaults into More via module prefs. */
export const NUTRITION_NAV_ENABLED = true;

export function MobileTabBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { role } = useHousehold();
  const insets = useSafeAreaInsets();
  const { primaryKeys, enabledKeys } = useModulePrefs();
  const [moreOpen, setMoreOpen] = useState(false);

  const navOptions = { enabledKeys };
  const primary = primaryModules(role, primaryKeys, navOptions);
  const more = moreModules(role, primaryKeys, navOptions);
  const current = moduleFromPath(pathname);
  const onMoreModule = Boolean(current && more.some((mod) => mod.key === current.key));
  const onSettings = pathname === SETTINGS_PATH || pathname.startsWith(`${SETTINGS_PATH}/`);
  const moreActive = moreOpen || onMoreModule || onSettings;

  function go(href: Href) {
    setMoreOpen(false);
    router.push(href);
  }

  return (
    <>
      <View style={StyleSheet.flatten([styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }])}>
        {primary.map((mod) => {
          const active = isModulePathActive(mod, pathname);
          return (
            <Link key={mod.key} href={mod.href as Href} asChild>
              <Pressable
                style={styles.tab}
                accessibilityRole="button"
                accessibilityLabel={mod.label}
                accessibilityState={{ selected: active }}>
                <View style={styles.iconSlot}>
                  <ModuleGlyph name={mod.key} active={active} size={22} />
                </View>
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]} numberOfLines={1}>
                  {mod.label}
                </Text>
              </Pressable>
            </Link>
          );
        })}
        <Pressable
          onPress={() => setMoreOpen(true)}
          style={styles.tab}
          accessibilityRole="button"
          accessibilityLabel="More"
          accessibilityHint="Opens more destinations"
          accessibilityState={{ selected: moreActive, expanded: moreOpen }}>
          <View style={styles.moreMark}>
            <Text style={[styles.moreWord, moreActive && styles.tabLabelActive]}>More</Text>
            <Text style={[styles.moreChevron, moreActive && styles.tabLabelActive]}>
              {moreOpen ? '▴' : '▾'}
            </Text>
          </View>
        </Pressable>
      </View>

      <AppModal visible={moreOpen} transparent animationType="fade" onRequestClose={() => setMoreOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMoreOpen(false)} accessibilityLabel="Close">
          <Pressable onPress={() => undefined} style={styles.card} accessibilityViewIsModal>
            <View style={styles.cardHead}>
              <Text style={styles.cardKicker}>Navigate</Text>
              <Text style={styles.cardTitle}>More</Text>
            </View>
            <View style={styles.list}>
              {more.map((mod) => (
                <MoreRow
                  key={mod.key}
                  mod={mod}
                  active={isModulePathActive(mod, pathname)}
                  onPress={() => go(mod.href as Href)}
                />
              ))}
              <MoreRow
                label="Settings"
                glyph="settings"
                active={onSettings}
                last
                onPress={() => go(SETTINGS_HREF)}
              />
            </View>
            <Pressable onPress={() => setMoreOpen(false)} style={styles.closeBtn} accessibilityRole="button">
              <Text style={styles.closeLabel}>Close</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </AppModal>
    </>
  );
}

function MoreRow({
  mod,
  label,
  glyph,
  active,
  last,
  onPress,
}: {
  mod?: AppModule;
  label?: string;
  glyph?: 'settings';
  active: boolean;
  last?: boolean;
  onPress: () => void;
}) {
  const name = mod?.key ?? glyph ?? 'settings';
  const text = mod?.label ?? label ?? 'Settings';
  return (
    <Pressable
      onPress={onPress}
      style={[styles.item, active && styles.itemActive, last && styles.itemLast]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}>
      <ModuleGlyph name={name} active={active} size={22} />
      <Text style={[styles.itemLabel, active && styles.itemLabelActive]}>{text}</Text>
      {active ? <Text style={styles.itemCheck}>Current</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bgSidebar,
    paddingTop: 6,
    paddingHorizontal: 4,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 52,
    paddingVertical: 4,
  },
  iconSlot: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  tabLabelActive: {
    color: colors.accent,
  },
  moreMark: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  moreWord: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  moreChevron: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 14,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
    overflow: 'hidden',
  },
  cardHead: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    gap: 4,
  },
  cardKicker: {
    color: colors.textDim,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  cardTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  list: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  item: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  itemLast: {
    borderBottomWidth: 0,
  },
  itemActive: {
    backgroundColor: colors.accentSoft,
  },
  itemLabel: {
    flex: 1,
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  itemLabelActive: {
    color: colors.accent,
  },
  itemCheck: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  closeLabel: {
    color: colors.textMuted,
    fontSize: 15,
    fontWeight: '700',
  },
});
