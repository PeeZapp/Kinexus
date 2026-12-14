import { useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { colors, radius } from '@/src/features/shell/theme';

/** Roughly 10 rows; longer lists scroll inside the menu. */
const MENU_MAX_HEIGHT = 372;

export type FilterOption<T extends string | number | null> = {
  value: T;
  label: string;
  /** Optional count shown dim on the right (multi menus). */
  count?: number;
};

export function useFilterMenus() {
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  function toggleMenu(id: string) {
    setOpenMenu((current) => (current === id ? null : id));
  }

  function pick<T>(apply: (value: T) => void) {
    return (value: T) => {
      apply(value);
      setOpenMenu(null);
    };
  }

  return { openMenu, toggleMenu, pick };
}

export function FilterBar({ children }: { children: ReactNode }) {
  return <View style={styles.filterRow}>{children}</View>;
}

export function FilterDropdown<T extends string | number | null>({
  id,
  label,
  value,
  valueLabel,
  open,
  options,
  active,
  onToggle,
  onSelect,
  style,
}: {
  id: string;
  label: string;
  value: T;
  valueLabel: string;
  open: boolean;
  options: FilterOption<T>[];
  active?: boolean;
  onToggle: (id: string) => void;
  onSelect: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const highlighted = active ?? value != null;
  const { height: windowHeight } = useWindowDimensions();
  const menuMaxHeight = Math.min(MENU_MAX_HEIGHT, Math.max(180, Math.round(windowHeight * 0.45)));
  return (
    <View style={[styles.dropdown, style, open && styles.dropdownOpen]} collapsable={false}>
      {open ? (
        <Pressable
          accessibilityLabel={`Close ${label} filter`}
          onPress={() => onToggle(id)}
          style={styles.backdrop}
        />
      ) : null}
      <Pressable
        onPress={() => onToggle(id)}
        style={[
          styles.dropdownTrigger,
          (highlighted || open) && styles.dropdownTriggerActive,
          open && styles.dropdownFront,
        ]}>
        <Text style={styles.dropdownKind}>{label}</Text>
        <Text
          style={[styles.dropdownValue, highlighted && styles.dropdownValueActive]}
          numberOfLines={1}
          ellipsizeMode="tail">
          {valueLabel}
        </Text>
        <Text style={styles.dropdownChevron}>{open ? '▴' : '▾'}</Text>
      </Pressable>
      {open ? (
        <View style={[styles.dropdownMenu, { maxHeight: menuMaxHeight }]} pointerEvents="auto">
          <ScrollView
            style={{ maxHeight: menuMaxHeight }}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
            bounces={false}>
            {options.map((option, index) => {
              const selected = option.value === value;
              return (
                <Pressable
                  key={`${id}-${String(option.value)}`}
                  onPress={(event) => {
                    event.stopPropagation?.();
                    onSelect(option.value);
                  }}
                  style={[
                    styles.dropdownItem,
                    index > 0 && styles.dropdownItemBorder,
                    selected && styles.dropdownItemActive,
                  ]}>
                  <Text style={[styles.dropdownItemLabel, selected && styles.dropdownItemLabelActive]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

/** Same look as FilterDropdown, but picks several values; the menu stays open while picking. */
export function FilterMultiDropdown<T extends string>({
  id,
  label,
  values,
  open,
  options,
  onToggle,
  onChange,
  anyLabel = 'Any',
  style,
}: {
  id: string;
  label: string;
  values: readonly T[];
  open: boolean;
  options: FilterOption<T>[];
  onToggle: (id: string) => void;
  onChange: (values: T[]) => void;
  anyLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const highlighted = values.length > 0;
  const { height: windowHeight } = useWindowDimensions();
  const menuMaxHeight = Math.min(MENU_MAX_HEIGHT, Math.max(180, Math.round(windowHeight * 0.45)));
  const first = options.find((o) => o.value === values[0])?.label ?? String(values[0] ?? '');
  const valueLabel = values.length === 0 ? anyLabel : values.length === 1 ? first : `${first} +${values.length - 1}`;
  const toggleValue = (value: T) =>
    onChange(values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);

  return (
    <View style={[styles.dropdown, style, open && styles.dropdownOpen]} collapsable={false}>
      {open ? (
        <Pressable accessibilityLabel={`Close ${label} filter`} onPress={() => onToggle(id)} style={styles.backdrop} />
      ) : null}
      <Pressable
        onPress={() => onToggle(id)}
        style={[
          styles.dropdownTrigger,
          (highlighted || open) && styles.dropdownTriggerActive,
          open && styles.dropdownFront,
        ]}>
        <Text style={styles.dropdownKind}>{label}</Text>
        <Text style={[styles.dropdownValue, highlighted && styles.dropdownValueActive]} numberOfLines={1} ellipsizeMode="tail">
          {valueLabel}
        </Text>
        <Text style={styles.dropdownChevron}>{open ? '▴' : '▾'}</Text>
      </Pressable>
      {open ? (
        <View style={[styles.dropdownMenu, { maxHeight: menuMaxHeight }]} pointerEvents="auto">
          <ScrollView
            style={{ maxHeight: menuMaxHeight }}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
            bounces={false}>
            <Pressable
              onPress={(event) => {
                event.stopPropagation?.();
                onChange([]);
              }}
              style={[styles.dropdownItem, values.length === 0 && styles.dropdownItemActive]}>
              <Text style={[styles.dropdownItemLabel, values.length === 0 && styles.dropdownItemLabelActive]}>{anyLabel}</Text>
            </Pressable>
            {options.map((option) => {
              const selected = values.includes(option.value);
              return (
                <Pressable
                  key={`${id}-${option.value}`}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  onPress={(event) => {
                    event.stopPropagation?.();
                    toggleValue(option.value);
                  }}
                  style={[styles.dropdownItem, styles.dropdownItemBorder, styles.multiItem, selected && styles.dropdownItemActive]}>
                  <Text style={[styles.dropdownItemLabel, styles.multiLabel, selected && styles.dropdownItemLabelActive]}>
                    {option.label}
                  </Text>
                  {option.count != null ? <Text style={styles.multiCount}>{option.count}</Text> : null}
                  <Text style={[styles.multiCheck, selected && styles.dropdownItemLabelActive]}>{selected ? '✓' : ''}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  multiMenu: { minWidth: 200 },
  multiItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  multiCount: { color: colors.textDim, fontSize: 12, fontWeight: '600' },
  multiLabel: { flex: 1 },
  multiCheck: { width: 14, color: colors.textDim, fontSize: 13, fontWeight: '800', textAlign: 'right' },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    alignSelf: 'stretch',
    width: '100%',
    gap: 8,
    position: 'relative',
    zIndex: 20,
    overflow: 'visible',
  },
  dropdown: {
    flexGrow: 1,
    flexBasis: 140,
    minWidth: 120,
    maxWidth: 220,
    position: 'relative',
    zIndex: 1,
    overflow: 'visible',
  },
  dropdownOpen: { zIndex: 40 },
  backdrop: {
    position: 'fixed',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 1,
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    paddingVertical: 7,
    paddingHorizontal: 10,
    minHeight: 34,
  },
  dropdownTriggerActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  dropdownFront: { position: 'relative', zIndex: 3 },
  dropdownKind: {
    color: colors.textDim,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  dropdownValue: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  dropdownValueActive: { color: colors.accent },
  dropdownChevron: { color: colors.textDim, fontSize: 11, fontWeight: '700' },
  dropdownMenu: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    marginTop: 4,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    overflow: 'hidden',
    zIndex: 100,
    elevation: 24,
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
  },
  dropdownItem: {
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  dropdownItemBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  dropdownItemActive: { backgroundColor: colors.accentSoft },
  dropdownItemLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  dropdownItemLabelActive: { color: colors.accent, fontWeight: '700' },
});
