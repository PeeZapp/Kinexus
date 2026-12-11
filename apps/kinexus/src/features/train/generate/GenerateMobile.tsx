import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackLink, Btn } from '@/src/features/household/ui';
import {
  TrainGenerateAudiencePicker,
  TrainGenerateControls,
} from '@/src/features/train/generate/controls';
import { GeneratePreviewDays } from '@/src/features/train/generate/GeneratePreview';
import type { TrainGenerateViewProps } from '@/src/features/train/generate/GenerateDesktop';
import { TRAIN_SPLIT_STYLE_OPTIONS, type PreviewDay, type TrainGeneratePrefs } from '@/src/features/train/generate/types';
import { TextAction, TrainButton } from '@/src/features/train/ui';
import { colors, radius, space } from '@/src/features/shell/theme';

function titleCase(value: string): string {
  const text = value.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function summaryLine(prefs: TrainGeneratePrefs, preview: readonly PreviewDay[]): string {
  const sessions = preview.filter((day) => !day.restDay).length;
  const split = TRAIN_SPLIT_STYLE_OPTIONS.find((option) => option.id === prefs.splitStyle);
  return [
    `${sessions} session${sessions === 1 ? '' : 's'}`,
    `${prefs.durationMin}m`,
    titleCase(prefs.goal),
    split && split.id !== 'auto' ? split.label : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function GenerateMobile(props: TrainGenerateViewProps) {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<'setup' | 'review'>('setup');
  const reviewing = step === 'review' && props.preview !== null;

  if (reviewing && props.preview) {
    return (
      <View style={styles.root}>
        <ScrollView
          key="review"
          style={styles.root}
          contentContainerStyle={[styles.content, { paddingBottom: space.lg }]}
          keyboardShouldPersistTaps="handled">
          <BackLink label="Setup" onPress={() => setStep('setup')} />
          <View style={styles.summary}>
            <View style={styles.summaryText}>
              <Text style={styles.summaryTitle}>Your week</Text>
              <Text style={styles.summaryMeta} numberOfLines={2}>
                {summaryLine(props.prefs, props.preview)}
              </Text>
            </View>
            <TextAction label="Edit" onPress={() => setStep('setup')} />
            <TextAction label="↻" tone="accent" onPress={props.onGenerate} />
          </View>
          <GeneratePreviewDays
            preview={props.preview}
            workouts={props.workouts}
            onViewDay={props.onViewDay}
            onOpenDayMenu={props.onOpenDayMenu}
          />
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.sm }]}>
          <Text style={styles.footerMeta}>{props.totalTimeMin} min</Text>
          <View style={styles.footerBtn}>
            <TrainButton
              label={props.applying ? 'Saving…' : 'Add to plan'}
              fill
              disabled={props.applying}
              onPress={props.onApply}
            />
          </View>
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      key="setup"
      style={styles.root}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 28 }]}
      keyboardShouldPersistTaps="handled">
      <BackLink label={props.backLabel} onPress={props.onBack} />
      <TrainGenerateAudiencePicker
        audience={props.prefs.audience}
        onChangeAudience={(audience) => props.onChangePrefs({ audience })}
      />
      <TrainGenerateControls
        prefs={props.prefs}
        onChange={props.onChangePrefs}
        onApplyPreset={props.onApplyPreset}
      />
      <Btn
        label="Generate week"
        onPress={() => {
          props.onGenerate();
          setStep('review');
        }}
      />
      {props.preview ? (
        <TrainButton label="Back to review" tone="ghost" onPress={() => setStep('review')} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: space.md, gap: space.sm },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.bgCard,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  summaryText: { flex: 1, gap: 2 },
  summaryTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  summaryMeta: { color: colors.textMuted, fontSize: 13 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
  footerMeta: { color: colors.textMuted, fontSize: 13 },
  footerBtn: { flex: 1 },
});
