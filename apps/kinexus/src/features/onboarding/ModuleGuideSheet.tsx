import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { Sheet } from '@/src/features/meals/meals-kit';
import { MODULES, type NavPrimaryModuleKey } from '@/src/features/shell/modules';
import { isPagedModuleKey, type PagedModuleKey } from '@/src/features/shell/module-pages';
import { colors, radius, space } from '@/src/features/shell/theme';

import { guideFor, type GuideFeature, type GuideSection } from './module-guide';

type GuidePrefs = {
  enabledKeys: readonly NavPrimaryModuleKey[];
  toggleModule: (key: NavPrimaryModuleKey) => void | Promise<void>;
  pageKeys: (moduleKey: PagedModuleKey) => string[];
  togglePage: (moduleKey: PagedModuleKey, pageKey: string) => void | Promise<void>;
};

type Props = {
  moduleKey: NavPrimaryModuleKey | null;
  prefs: GuidePrefs;
  onClose: () => void;
};

export function ModuleGuideSheet({ moduleKey, prefs, onClose }: Props) {
  const [sectionKey, setSectionKey] = useState<string | null>(null);

  useEffect(() => {
    setSectionKey(null);
  }, [moduleKey]);

  const guide = moduleKey ? guideFor(moduleKey) : null;
  const mod = moduleKey ? MODULES.find((item) => item.key === moduleKey) : null;
  const moduleOn = moduleKey ? prefs.enabledKeys.includes(moduleKey) : false;
  const paged = moduleKey ? isPagedModuleKey(moduleKey) : false;
  const pageOn = paged && moduleKey ? new Set(prefs.pageKeys(moduleKey as PagedModuleKey)) : new Set<string>();
  const section = guide?.sections.find((item) => item.key === sectionKey) ?? null;

  const closeAll = () => {
    setSectionKey(null);
    onClose();
  };

  const closeSection = () => setSectionKey(null);

  return (
    <>
      <Sheet visible={Boolean(guide && mod)} title={mod?.label ?? ''} onClose={closeAll} wide>
        {guide && moduleKey && mod ? (
          <View style={styles.stack}>
            <View style={styles.row}>
              <View style={styles.fill}>
                <Text style={styles.summary}>{guide.summary}</Text>
              </View>
              <Switch
                value={moduleOn}
                onValueChange={() => void prefs.toggleModule(moduleKey)}
                trackColor={{ true: colors.accentMuted, false: colors.border }}
                thumbColor={moduleOn ? colors.accent : colors.textMuted}
                accessibilityLabel={mod.label}
              />
            </View>

            <Text style={styles.sectionLabel}>Sections</Text>
            {guide.sections.map((item) => {
              const on = !item.toggleable || pageOn.has(item.key);
              const onlyOne = moduleOn && item.toggleable && pageOn.size <= 1 && on;
              return (
                <View key={item.key} style={[styles.sectionRow, on && moduleOn && styles.sectionRowOn]}>
                  <Pressable
                    onPress={() => setSectionKey(item.key)}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.label} details`}
                    style={({ pressed }) => [styles.sectionHit, pressed && styles.pressed]}>
                    <Text style={styles.sectionTitle}>{item.label}</Text>
                    <Text style={styles.sectionSummary} numberOfLines={2}>
                      {item.summary}
                    </Text>
                    <Text style={styles.more}>Details</Text>
                  </Pressable>
                  {item.toggleable ? (
                    <Switch
                      value={on && moduleOn}
                      disabled={onlyOne}
                      onValueChange={() => {
                        if (!moduleOn) void prefs.toggleModule(moduleKey);
                        else void prefs.togglePage(moduleKey as PagedModuleKey, item.key);
                      }}
                      trackColor={{ true: colors.accentMuted, false: colors.border }}
                      thumbColor={on && moduleOn ? colors.accent : colors.textMuted}
                      accessibilityLabel={`${item.label} section`}
                    />
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}
      </Sheet>

      <Sheet
        visible={Boolean(section)}
        title={section?.label ?? ''}
        onClose={closeSection}
        wide
        scrollTopToken={sectionKey ? sectionKey.length : 0}>
        {section ? <SectionBody section={section} /> : null}
      </Sheet>
    </>
  );
}

function SectionBody({ section }: { section: GuideSection }) {
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    setOpenId(null);
  }, [section.key]);
  return (
    <View style={styles.stack}>
      <Text style={styles.summary}>{section.summary}</Text>
      {section.features.map((feat) => (
        <FeatureRow
          key={feat.id}
          feature={feat}
          open={openId === feat.id}
          onPress={() => setOpenId((cur) => (cur === feat.id ? null : feat.id))}
        />
      ))}
    </View>
  );
}

function FeatureRow({
  feature,
  open,
  onPress,
}: {
  feature: GuideFeature;
  open: boolean;
  onPress: () => void;
}) {
  return (
    <View style={[styles.featureCard, open && styles.featureCardOpen]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => pressed && styles.pressed}>
        <View style={styles.featureHead}>
          <Text style={styles.featureTitle}>{feature.title}</Text>
          <Text style={styles.chevron}>{open ? '▾' : '▸'}</Text>
        </View>
      </Pressable>
      {open ? (
        <View style={styles.featureBody}>
          <Text style={styles.featureText}>{feature.body}</Text>
          <VideoSlot feature={feature} />
        </View>
      ) : null}
    </View>
  );
}

function VideoSlot({ feature }: { feature: GuideFeature }) {
  if (feature.videoUrl) {
    return (
      <Pressable
        onPress={() => void Linking.openURL(feature.videoUrl!)}
        accessibilityRole="link"
        accessibilityLabel={`Play demo for ${feature.title}`}
        style={({ pressed }) => [styles.videoSlot, styles.videoReady, pressed && styles.pressed]}>
        <Text style={styles.videoPlay}>▶</Text>
        <Text style={styles.videoLabel}>Play demo</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.videoSlot} accessibilityLabel="Demo coming">
      <Text style={styles.videoMuted}>Demo coming</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.md, paddingTop: space.sm },
  fill: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  summary: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  sectionLabel: {
    color: colors.textDim,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    paddingVertical: space.sm,
    paddingHorizontal: space.sm,
    opacity: 0.85,
  },
  sectionRowOn: { opacity: 1, borderColor: colors.accentMuted },
  sectionHit: { flex: 1, minWidth: 0, gap: 2 },
  sectionTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  sectionSummary: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  more: { color: colors.accent, fontSize: 12, fontWeight: '700', marginTop: 4 },
  featureCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    padding: space.sm,
    gap: space.sm,
  },
  featureCardOpen: { borderColor: colors.accentMuted },
  featureHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  featureTitle: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '700' },
  chevron: { color: colors.textDim, fontSize: 14, fontWeight: '700' },
  featureBody: { gap: space.sm },
  featureText: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  videoSlot: {
    minHeight: 72,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    backgroundColor: colors.bgHover,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  videoReady: {
    borderStyle: 'solid',
    borderColor: colors.accentMuted,
    backgroundColor: colors.accentSoft,
    flexDirection: 'row',
    gap: 8,
  },
  videoPlay: { color: colors.accent, fontSize: 16, fontWeight: '800' },
  videoLabel: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  videoMuted: { color: colors.textDim, fontSize: 13, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
