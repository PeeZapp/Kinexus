import { Slot } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AiKeyConnectNudge } from '@/src/features/ai/AiKeyConnectNudge';
import { AiChatConnectNudge } from '@/src/features/connectors/AiChatConnectNudge';
import { SetupNudge } from '@/src/features/onboarding/SetupNudge';
import { HouseholdGate } from '@/src/features/household/HouseholdGate';
import { colors } from '@/src/features/shell/theme';

export default function CalendarLayout() {
  return (
    <HouseholdGate module="Calendar">
      <View style={styles.root}>
        <SetupNudge sections={['calendar']} />
        <AiChatConnectNudge section="calendar" />
        <AiKeyConnectNudge section="calendar" />
        <View style={styles.body}>
          <Slot />
        </View>
      </View>
    </HouseholdGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1 },
});
