import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SettingsPage } from '@/src/features/household/SettingsPage';
import { Btn, Card } from '@/src/features/household/ui';
import { colors, space } from '@/src/features/shell/theme';
import { confirmAction } from '@/src/lib/confirm';
import { useHousehold } from '@/src/lib/household';
import { useModulePrefs } from '@/src/lib/use-module-prefs';

import { useOnboardingProgress } from './progress';
import { sectionsFor } from './sections';

/** Settings → Setup: re-run the whole wizard or any one section. */
export function SetupHub() {
  const router = useRouter();
  const { role, activeHousehold, isReady } = useHousehold();
  const prefs = useModulePrefs();
  const { ready, progress, reset } = useOnboardingProgress();
  const sections = sectionsFor({ role, enabledKeys: prefs.enabledKeys, hasHousehold: !!activeHousehold });

  if (!isReady || !prefs.ready || !ready) return <SettingsPage loading />;

  const doneCount = sections.filter((s) => progress.sections[s.key] === 'done').length;

  return (
    <SettingsPage>
      <Card style={styles.head}>
        <View style={styles.fill}>
          <Text style={styles.title}>Setup</Text>
          <Text style={styles.muted}>
            {doneCount}/{sections.length} done
          </Text>
        </View>
        <Btn label={progress.finishedAt ? 'Run again' : 'Start'} onPress={() => router.push('/setup' as Href)} />
      </Card>
      <Card style={styles.list}>
        {sections.map((s) => {
          const status = progress.sections[s.key];
          return (
            <Pressable
              key={s.key}
              accessibilityRole="button"
              onPress={() => router.push(`/setup?section=${s.key}&single=1` as Href)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <Text style={styles.icon}>{s.icon}</Text>
              <Text style={styles.label}>{s.title}</Text>
              <Text style={[styles.status, status === 'done' && styles.statusDone]}>
                {status === 'done' ? 'Done' : status === 'skipped' ? 'Skipped' : ''}
              </Text>
              <Text style={styles.chev}>›</Text>
            </Pressable>
          );
        })}
      </Card>
      <Btn
        label="Reset setup progress"
        variant="ghost"
        compact
        onPress={() =>
          void confirmAction('Reset setup progress?', 'Your settings stay as they are.').then((ok) => {
            if (ok) reset();
          })
        }
      />
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  title: { color: colors.text, fontSize: 18, fontWeight: '800' },
  muted: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  list: { paddingVertical: space.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 12 },
  icon: { fontSize: 18, width: 26, textAlign: 'center' },
  label: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  status: { color: colors.textDim, fontSize: 13 },
  statusDone: { color: colors.accent },
  chev: { color: colors.textDim, fontSize: 20 },
  pressed: { opacity: 0.7 },
});
