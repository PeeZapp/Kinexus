import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Card } from '@/src/features/household/ui';
import { OptionTiles } from '@/src/features/household/option-tiles';
import { pagesForModule, type PagedModuleKey } from '@/src/features/shell/module-pages';
import {
  MAX_PRIMARY_MODULES,
  moreModules,
  MODULES,
  roleAllowedPlaceableKeys,
  type NavPrimaryModuleKey,
} from '@/src/features/shell/modules';
import { colors, space } from '@/src/features/shell/theme';
import { useHousehold } from '@/src/lib/household';
import { useModulePrefs } from '@/src/lib/use-module-prefs';

export function ModulePrefsPanel() {
  const { modules, pages, homeTabs } = useModulePrefsSections();
  return (
    <View style={styles.stack}>
      {modules}
      {pages}
      {homeTabs}
    </View>
  );
}

/** Modules / Pages / Home tabs cards, separately placeable. Pages is null when no paged module is on. */
export function useModulePrefsSections(): {
  modules: ReactNode;
  pages: ReactNode;
  homeTabs: ReactNode;
} {
  const { role } = useHousehold();
  const {
    ready,
    enabledKeys,
    toggleModule,
    pageKeys,
    togglePage,
    isPagedModuleKey,
    primaryKeys,
    togglePrimary,
  } = useModulePrefs();
  const [pagesModule, setPagesModule] = useState<PagedModuleKey | null>(null);

  const placeableKeys = roleAllowedPlaceableKeys(role);
  const enabledSet = new Set(enabledKeys);
  const onModules = placeableKeys
    .map((key) => MODULES.find((mod) => mod.key === key)!)
    .filter((mod) => enabledSet.has(mod.key as NavPrimaryModuleKey));
  const offModules = placeableKeys
    .map((key) => MODULES.find((mod) => mod.key === key)!)
    .filter((mod) => !enabledSet.has(mod.key as NavPrimaryModuleKey));

  const navOptions = { enabledKeys };
  const more = moreModules(role, primaryKeys, navOptions);
  const atCap = primaryKeys.length >= MAX_PRIMARY_MODULES;

  const activePagesModule: PagedModuleKey | null =
    pagesModule && enabledSet.has(pagesModule)
      ? pagesModule
      : (onModules.find((mod) => isPagedModuleKey(mod.key))?.key as PagedModuleKey | undefined) ??
        null;

  if (!ready) {
    return {
      modules: (
        <Card>
          <Text style={styles.muted}>Loading…</Text>
        </Card>
      ),
      pages: null,
      homeTabs: null,
    };
  }

  const modules = (
      <Card style={styles.card}>
        <Text style={styles.title}>Modules</Text>
        <OptionTiles
          label="On"
          rows={onModules.map((mod) => {
            const key = mod.key as NavPrimaryModuleKey;
            return {
              key: mod.key,
              label: mod.label,
              active: true,
              onPress: () => void toggleModule(key),
            };
          })}
        />
        {offModules.length > 0 ? (
          <OptionTiles
            label="Off"
            rows={offModules.map((mod) => {
              const key = mod.key as NavPrimaryModuleKey;
              return {
                key: mod.key,
                label: mod.label,
                active: false,
                onPress: () => void toggleModule(key),
              };
            })}
          />
        ) : null}
      </Card>
  );

  const pages = onModules.some((mod) => isPagedModuleKey(mod.key)) ? (
        <Card style={styles.card}>
          <Text style={styles.title}>Pages</Text>
          <OptionTiles
            label="Module"
            rows={onModules
              .filter((mod) => isPagedModuleKey(mod.key))
              .map((mod) => {
                const key = mod.key as PagedModuleKey;
                return {
                  key: mod.key,
                  label: mod.label,
                  active: activePagesModule === key,
                  onPress: () => setPagesModule(key),
                };
              })}
          />
          {activePagesModule ? (
            <OptionTiles
              label={MODULES.find((mod) => mod.key === activePagesModule)?.label ?? 'Pages'}
              rows={pagesForModule(activePagesModule).map((page) => {
                const active = pageKeys(activePagesModule).includes(page.key);
                const onlyOne = pageKeys(activePagesModule).length <= 1 && active;
                return {
                  key: page.key,
                  label: page.label,
                  active,
                  disabled: onlyOne,
                  onPress: onlyOne
                    ? undefined
                    : () => void togglePage(activePagesModule, page.key),
                };
              })}
            />
          ) : null}
        </Card>
      ) : null;

  const homeTabs = (
      <Card style={styles.card}>
        <Text style={styles.title}>Home tabs</Text>
        <OptionTiles
          label="Primary"
          rows={onModules.map((mod) => {
            const key = mod.key as NavPrimaryModuleKey;
            const active = primaryKeys.includes(key);
            const disabled = !active && atCap;
            return {
              key: mod.key,
              label: mod.label,
              active,
              disabled,
              onPress: disabled ? undefined : () => void togglePrimary(key),
            };
          })}
        />
        {more.length > 0 ? (
          <View style={styles.moreBlock}>
            <Text style={styles.sectionLabel}>More</Text>
            <Text style={styles.moreList}>{more.map((mod) => mod.label).join(' · ')}</Text>
          </View>
        ) : onModules.length > 0 ? (
          <Text style={styles.muted}>All enabled modules are on the primary bar.</Text>
        ) : null}
      </Card>
  );

  return { modules, pages, homeTabs };
}

const styles = StyleSheet.create({
  stack: {
    gap: space.md,
  },
  card: {
    gap: space.md,
  },
  title: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  moreBlock: {
    gap: 6,
  },
  sectionLabel: {
    color: colors.textDim,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  moreList: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  muted: {
    color: colors.textMuted,
    fontSize: 13,
  },
});
