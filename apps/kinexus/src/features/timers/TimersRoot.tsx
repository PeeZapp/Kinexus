import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { CookTimerProvider } from '@/src/features/timers/cook-timer-context';
import { TimerFlashOverlay } from '@/src/features/timers/TimerFlashOverlay';
import { TimerAlertPrefsProvider } from '@/src/features/timers/use-timer-alert-prefs';

export function TimersRoot({ children }: { children: ReactNode }) {
  return (
    <TimerAlertPrefsProvider>
      <CookTimerProvider>
        <View style={styles.root}>
          {children}
          <TimerFlashOverlay />
        </View>
      </CookTimerProvider>
    </TimerAlertPrefsProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
