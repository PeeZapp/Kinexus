import { Slot } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AiKeyConnectNudge } from '@/src/features/ai/AiKeyConnectNudge';
import { AiChatConnectNudge } from '@/src/features/connectors/AiChatConnectNudge';
import { TrainSubnav } from '@/src/features/train/TrainSubnav';
import { TrainWeekProvider } from '@/src/features/train/TrainWeekContext';
import { SetupNudge } from '@/src/features/onboarding/SetupNudge';
import { HouseholdGate } from '@/src/features/household/HouseholdGate';
import { colors } from '@/src/features/shell/theme';

export default function TrainLayout() {
  return (
    <HouseholdGate module="Train">
      <TrainWeekProvider>
        <View style={styles.root}>
          <TrainSubnav />
          <SetupNudge sections={['train']} />
          <AiChatConnectNudge section="train" />
          <AiKeyConnectNudge section="train" />
          <View style={styles.body}>
            <Slot />
          </View>
        </View>
      </TrainWeekProvider>
    </HouseholdGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1 },
});
