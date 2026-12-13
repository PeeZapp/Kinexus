import { StyleSheet, Switch, Text, View } from 'react-native';

import { Card } from '@/src/features/household/ui';
import {
  type TimerAlertChannels,
  type TimerAlertSection,
} from '@/src/features/timers/timer-alert-prefs';
import { useTimerAlertPrefs } from '@/src/features/timers/use-timer-alert-prefs';
import { colors, space } from '@/src/features/shell/theme';

const SECTIONS: { id: TimerAlertSection; title: string }[] = [
  { id: 'meals', title: 'Recipes' },
  { id: 'train', title: 'Train' },
];

const CHANNELS: { id: keyof TimerAlertChannels; label: string }[] = [
  { id: 'flash', label: 'Flash' },
  { id: 'sound', label: 'Sound' },
  { id: 'haptic', label: 'Haptic' },
];

export function TimerAlertSettingsPanel() {
  const { ready, prefs, setChannel } = useTimerAlertPrefs();
  if (!ready) return null;

  return (
    <Card>
      <Text style={styles.title}>Timer alerts</Text>
      <View style={styles.sections}>
        {SECTIONS.map((section) => (
          <View key={section.id} style={styles.section}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <View style={styles.list}>
              {CHANNELS.map((channel) => {
                const on = prefs[section.id][channel.id];
                return (
                  <View key={channel.id} style={styles.row}>
                    <Text style={styles.rowLabel}>{channel.label}</Text>
                    <Switch
                      value={on}
                      onValueChange={(next) => void setChannel(section.id, channel.id, next)}
                      thumbColor={on ? colors.bg : undefined}
                      trackColor={{ false: colors.border, true: colors.accent }}
                    />
                  </View>
                );
              })}
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  sections: { gap: space.md },
  section: { gap: 8 },
  sectionTitle: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  list: { gap: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  rowLabel: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
});
