import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius } from '@/src/features/shell/theme';
import { useAlertsUnreadCount } from '@/src/features/alerts/use-alerts';

export function AlertsBell({
  compact,
  size,
  style,
}: {
  compact?: boolean;
  /** Square control sized to the date + sign-out block; icon scales to fill it. */
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const unread = useAlertsUnreadCount();
  const count = unread.data ?? 0;
  const label = count > 99 ? '99+' : String(count);
  const header = typeof size === 'number' && size > 0;
  // Emoji glyphs sit inside their em-box — bump past `size` so the visible bell fills the square.
  const glyphSize = header ? Math.round(size * 1.05) : 16;
  const badgeSize = header ? Math.max(14, Math.round(size * 0.36)) : 16;
  const badgeLabelSize = header ? Math.max(9, Math.round(size * 0.24)) : 10;

  return (
    <Link href="/alerts" asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={count > 0 ? `Alerts, ${count} unread` : 'Alerts'}
        hitSlop={header ? 4 : 8}
        style={({ pressed }) => [
          styles.btn,
          header
            ? {
                width: size,
                height: size,
                paddingHorizontal: 0,
                paddingVertical: 0,
                justifyContent: 'center',
                alignItems: 'center',
                overflow: 'hidden',
              }
            : null,
          style,
          pressed && styles.pressed,
        ]}>
        <View style={[styles.glyphWrap, header ? { width: size, height: size } : null]}>
          <Text
            style={[
              styles.glyph,
              header
                ? {
                    fontSize: glyphSize,
                    lineHeight: size,
                    width: size,
                    height: size,
                    textAlign: 'center',
                  }
                : null,
            ]}>
            🔔
          </Text>
          {count > 0 ? (
            <View
              style={[
                styles.badge,
                header
                  ? {
                      top: 0,
                      right: 0,
                      minWidth: badgeSize,
                      height: badgeSize,
                    }
                  : null,
              ]}>
              <Text style={[styles.badgeLabel, header ? { fontSize: badgeLabelSize } : null]} numberOfLines={1}>
                {label}
              </Text>
            </View>
          ) : null}
        </View>
        {compact || header ? null : <Text style={styles.text}>Alerts</Text>}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.bgHover,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: { opacity: 0.82 },
  glyphWrap: { position: 'relative', width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  glyph: { fontSize: 16, lineHeight: 18 },
  badge: {
    position: 'absolute',
    top: -6,
    right: -10,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
    borderWidth: 1,
    borderColor: colors.bgSidebar,
  },
  badgeLabel: { color: colors.bg, fontSize: 10, fontWeight: '800', paddingHorizontal: 1 },
  text: { color: colors.text, fontSize: 13, fontWeight: '700' },
});
