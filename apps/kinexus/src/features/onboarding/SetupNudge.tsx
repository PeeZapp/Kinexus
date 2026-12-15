import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '@/src/features/shell/theme';
import { useHousehold } from '@/src/lib/household';
import { useModulePrefs } from '@/src/lib/use-module-prefs';

import { useOnboardingProgress } from './progress';
import { shouldNudge } from './progress-model';
import { sectionsFor, type SectionKey } from './sections';

/**
 * One-line strip on a module for people who skipped its setup.
 * Pass several keys to nudge the first one still open (e.g. Food, then Recipes).
 */
export function SetupNudge({ sections: keys }: { sections: readonly SectionKey[] }) {
  const router = useRouter();
  const { role, activeHousehold, isReady } = useHousehold();
  const prefs = useModulePrefs();
  const { ready, progress, dismissNudge } = useOnboardingProgress();

  if (!ready || !isReady || !prefs.ready) return null;
  const allowed = sectionsFor({ role, enabledKeys: prefs.enabledKeys, hasHousehold: !!activeHousehold });
  const section = keys
    .map((key) => allowed.find((s) => s.key === key))
    .find((s) => s && shouldNudge(progress, s.key));
  if (!section) return null;

  return (
    <View style={styles.strip}>
      <Pressable
        onPress={() => router.push(`/setup?section=${section.key}&single=1` as Href)}
        accessibilityRole="button"
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
        <Text style={styles.icon}>{section.icon}</Text>
        <Text style={styles.label} numberOfLines={1}>
          Set up {section.title}
        </Text>
        <Text style={styles.arrow}>→</Text>
      </Pressable>
      <Pressable
        onPress={() => dismissNudge(section.key)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Hide ${section.title} setup reminder`}
        style={({ pressed }) => pressed && styles.pressed}>
        <Text style={styles.close}>✕</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.md,
    marginTop: space.sm,
    marginBottom: space.xs,
    paddingLeft: 12,
    paddingRight: 10,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.xs, minWidth: 0 },
  icon: { fontSize: 14 },
  label: { flexShrink: 1, color: colors.accent, fontSize: 13, fontWeight: '700' },
  arrow: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  close: { color: colors.textMuted, fontSize: 13, fontWeight: '700', paddingHorizontal: 4 },
  pressed: { opacity: 0.7 },
});
