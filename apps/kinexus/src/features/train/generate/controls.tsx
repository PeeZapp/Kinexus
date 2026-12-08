import { StyleSheet, View } from 'react-native';

import { DAYS, REMIX_DURATIONS } from '@kinexus/domain';

import { OptionTiles } from '@/src/features/household/option-tiles';
import { DayPicker, Section } from '@/src/features/shell/generate-controls';
import { TRAIN_GENERATE_PRESETS } from '@/src/features/train/generate/presets';
import {
  TRAIN_SPLIT_STYLE_OPTIONS,
  type TrainGenerateAudience,
  type TrainGeneratePrefs,
} from '@/src/features/train/generate/types';

const LENGTHS = REMIX_DURATIONS.filter((value) => value === 30 || value === 40 || value === 50 || value === 60);

export function TrainGenerateAudiencePicker({
  audience,
  onChangeAudience,
}: {
  audience: TrainGenerateAudience;
  buddies?: readonly { id: string; name: string }[];
  buddyUserIds?: readonly string[];
  onChangeAudience: (audience: TrainGenerateAudience) => void;
  onChangeBuddies?: (ids: string[]) => void;
}) {
  return (
    <Section label="Share plan">
      <OptionTiles
        rows={[
          {
            key: 'me',
            label: 'Private',
            active: audience === 'me',
            onPress: () => onChangeAudience('me'),
          },
          {
            key: 'household',
            label: 'Family',
            active: audience === 'household',
            onPress: () => onChangeAudience('household'),
          },
          {
            key: 'buddies',
            label: 'Buddies',
            active: audience === 'buddies',
            onPress: () => onChangeAudience('buddies'),
          },
          {
            key: 'both',
            label: 'Both',
            active: audience === 'both',
            onPress: () => onChangeAudience('both'),
          },
        ]}
      />
    </Section>
  );
}

export function TrainGenerateControls({
  prefs,
  onChange,
  onApplyPreset,
}: {
  prefs: TrainGeneratePrefs;
  equipmentOptions?: readonly string[];
  bodyParts?: readonly string[];
  onChange: (patch: Partial<TrainGeneratePrefs>) => void;
  onApplyPreset: (id: string) => void;
}) {
  const selectedDays = new Set(prefs.days);

  return (
    <View style={styles.stack}>
      <Section label="Week style">
        <OptionTiles
          rows={TRAIN_GENERATE_PRESETS.map((preset) => ({
            key: preset.id,
            label: preset.name,
            active: false,
            onPress: () => onApplyPreset(preset.id),
          }))}
        />
      </Section>

      <DayPicker
        availableDays={DAYS}
        selected={selectedDays}
        onToggle={(day) => {
          const next = new Set(prefs.days);
          if (next.has(day)) {
            if (next.size <= 1) return;
            next.delete(day);
          } else next.add(day);
          const days = DAYS.filter((item) => next.has(item));
          onChange({ days, daysPerWeek: days.length });
        }}
        onSelectAll={() => onChange({ days: [...DAYS], daysPerWeek: 7 })}
      />

      <Section label="Session length">
        <OptionTiles
          rows={LENGTHS.map((value) => ({
            key: String(value),
            label: `${value}m`,
            active: prefs.durationMin === value,
            onPress: () => onChange({ durationMin: value }),
          }))}
        />
      </Section>

      <Section label="Split">
        <OptionTiles
          rows={TRAIN_SPLIT_STYLE_OPTIONS.map((option) => ({
            key: option.id,
            label: option.label,
            active: prefs.splitStyle === option.id,
            onPress: () => onChange({ splitStyle: option.id }),
          }))}
        />
      </Section>

      <Section label="Workouts" last>
        <OptionTiles
          rows={[
            {
              key: 'intents',
              label: 'Intents only',
              active: !prefs.fillWorkouts,
              onPress: () => onChange({ fillWorkouts: false }),
            },
            {
              key: 'fill',
              label: 'Fill workouts',
              active: prefs.fillWorkouts,
              onPress: () => onChange({ fillWorkouts: true }),
            },
          ]}
        />
      </Section>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 0 },
});
