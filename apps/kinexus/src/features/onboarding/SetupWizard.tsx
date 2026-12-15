import { useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Btn } from '@/src/features/household/ui';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useHousehold } from '@/src/lib/household';
import { useModulePrefs } from '@/src/lib/use-module-prefs';

import { useOnboardingProgress } from './progress';
import { sectionsFor, type SectionKey } from './sections';
import { SectionBody } from './steps';
import { StepScopeProvider, useStepScope } from './step-context';

export const SETUP_HUB_HREF = '/settings/setup' as Href;

/**
 * Full setup flow. `single` runs one section and returns to the Settings hub.
 * New sign-ups reach it from the first-run prompt; anyone can re-run it from Settings → Setup.
 */
export function SetupWizard({ startAt, single }: { startAt?: SectionKey; single?: boolean }) {
  const router = useRouter();
  const { mode } = useExperienceMode();
  const desktop = mode === 'desktop';
  const { role, activeHousehold, isReady } = useHousehold();
  const prefs = useModulePrefs();
  const { ready, progress, mark, finish } = useOnboardingProgress();

  const sections = useMemo(
    () => sectionsFor({ role, enabledKeys: prefs.enabledKeys, hasHousehold: !!activeHousehold }),
    [activeHousehold, prefs.enabledKeys, role],
  );
  const [current, setCurrent] = useState<SectionKey | 'done'>(startAt ?? 'welcome');
  const step = useStepScope(current === 'done' ? 'welcome' : current);
  const [leaving, setLeaving] = useState(false);

  /** Save whatever the step has open, then move. Stays put if a save failed (the step shows why). */
  const leave = async (move: () => void) => {
    if (leaving) return;
    setLeaving(true);
    try {
      if (await step.flush()) move();
    } finally {
      setLeaving(false);
    }
  };

  // A section can drop out (module turned off); land on the nearest one still shown.
  const loaded = isReady && prefs.ready && ready;
  useEffect(() => {
    if (!loaded || current === 'done' || sections.some((s) => s.key === current)) return;
    setCurrent(sections[0]?.key ?? 'done');
  }, [current, loaded, sections]);

  if (!loaded) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const index = sections.findIndex((s) => s.key === current);
  const section = index >= 0 ? sections[index] : null;
  const exit = () => (single && router.canGoBack() ? router.back() : router.navigate(SETUP_HUB_HREF));

  const advance = (status: 'done' | 'skipped') =>
    void leave(() => {
      if (!section) return;
      mark(section.key, status);
      if (single) return exit();
      setCurrent(sections[index + 1]?.key ?? 'done');
    });

  const goTo = (key: SectionKey) => void leave(() => setCurrent(key));

  const skipSection = () =>
    void leave(() => {
      if (single || !section) return exit();
      // "Skip all": mark everything left as skipped and finish.
      sections.slice(index).forEach((s) => {
        if (!progress.sections[s.key]) mark(s.key, 'skipped');
      });
      setCurrent('done');
    });

  const rail = (
    <View style={[styles.rail, !desktop && styles.railMobile]}>
      {sections.map((s, i) => {
        const status = progress.sections[s.key];
        const active = s.key === current;
        return (
          <Pressable
            key={s.key}
            onPress={() => goTo(s.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={s.title}
            style={({ pressed }) => [
              desktop ? styles.railItem : styles.dot,
              active && (desktop ? styles.railItemOn : styles.dotOn),
              !active && status === 'done' && !desktop && styles.dotDone,
              pressed && styles.pressed,
            ]}>
            {desktop ? (
              <>
                <Text style={styles.railIcon}>{s.icon}</Text>
                <Text style={[styles.railLabel, active && styles.railLabelOn]} numberOfLines={1}>
                  {s.title}
                </Text>
                <Text style={styles.railStatus}>{status === 'done' ? '✓' : status === 'skipped' ? '–' : ''}</Text>
              </>
            ) : (
              <Text style={styles.srOnly}>{i + 1}</Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );

  if (current === 'done' || !section) {
    return (
      <View style={styles.center}>
        <Text style={styles.doneIcon}>🎉</Text>
        <Text style={styles.doneTitle}>You're set up</Text>
        <View style={styles.doneActions}>
          <Btn
            label="Go to Today"
            onPress={() => {
              finish();
              router.replace('/today');
            }}
          />
          <Btn label="Review sections" variant="secondary" onPress={exit} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, desktop && styles.rootDesktop]}>
      {desktop ? <ScrollView style={styles.railScroll}>{rail}</ScrollView> : null}
      <View style={styles.main}>
        <View style={styles.header}>
          <Text style={styles.icon}>{section.icon}</Text>
          <Text style={styles.title} numberOfLines={1}>
            {section.title}
          </Text>
          <Text style={styles.count}>
            {index + 1}/{sections.length}
          </Text>
          <Pressable onPress={() => void leave(exit)} accessibilityRole="button" style={({ pressed }) => pressed && styles.pressed}>
            <Text style={styles.exit}>Exit</Text>
          </Pressable>
        </View>
        {!desktop ? rail : null}
        <View style={styles.body}>
          <StepScopeProvider value={step.value}>
            <SectionBody section={section.key} prefs={prefs} onComplete={() => advance('done')} />
          </StepScopeProvider>
        </View>
        <View style={styles.footer}>
          {!single && index > 0 ? (
            <Btn label="Back" variant="ghost" compact disabled={leaving} onPress={() => goTo(sections[index - 1].key)} />
          ) : (
            <View />
          )}
          <View style={styles.footerRight}>
            <Btn label={single ? 'Cancel' : 'Skip all'} variant="ghost" compact disabled={leaving} onPress={single ? exit : skipSection} />
            <Btn label="Skip" variant="secondary" compact disabled={leaving} onPress={() => advance('skipped')} />
            <Btn
              label={single || index === sections.length - 1 ? 'Done' : 'Next'}
              compact
              busy={leaving}
              onPress={() => advance('done')}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  rootDesktop: { flexDirection: 'row' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.lg },
  railScroll: { maxWidth: 240, borderRightWidth: 1, borderRightColor: colors.border },
  rail: { padding: space.sm, gap: 4 },
  railMobile: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  railItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.sm,
    paddingVertical: 9,
    borderRadius: radius.md,
  },
  railItemOn: { backgroundColor: colors.accentSoft },
  railIcon: { fontSize: 16, width: 22, textAlign: 'center' },
  railLabel: { flex: 1, color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  railLabelOn: { color: colors.accent },
  railStatus: { color: colors.textDim, fontSize: 13, width: 14 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
  dotOn: { width: 22, backgroundColor: colors.accent },
  dotDone: { backgroundColor: colors.accentMuted },
  srOnly: { width: 0, height: 0, opacity: 0 },
  main: { flex: 1, minWidth: 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingTop: space.md,
    paddingBottom: space.xs,
  },
  icon: { fontSize: 22 },
  title: { flex: 1, color: colors.text, fontSize: 22, fontWeight: '800' },
  count: { color: colors.textDim, fontSize: 13, fontWeight: '600' },
  exit: { color: colors.textMuted, fontSize: 14, fontWeight: '600', paddingHorizontal: space.xs },
  body: { flex: 1, minHeight: 0 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    padding: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  footerRight: { flexDirection: 'row', gap: space.xs },
  doneIcon: { fontSize: 44 },
  doneTitle: { color: colors.text, fontSize: 22, fontWeight: '800' },
  doneActions: { flexDirection: 'row', gap: space.sm },
  pressed: { opacity: 0.7 },
});
