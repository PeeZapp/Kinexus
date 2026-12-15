import { Slot } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AiBlockedBanner } from '@/src/features/ai/AiBlockedBanner';
import { AiKeyConnectNudge } from '@/src/features/ai/AiKeyConnectNudge';
import { AiChatConnectNudge } from '@/src/features/connectors/AiChatConnectNudge';
import { SetupNudge } from '@/src/features/onboarding/SetupNudge';
import { HouseholdGate } from '@/src/features/household/HouseholdGate';
import { NutritionSubnav } from '@/src/features/nutrition/NutritionSubnav';
import { colors } from '@/src/features/shell/theme';

export default function NutritionLayout() {
  return (
    <HouseholdGate module="Nutrition">
      <View style={styles.root}>
        <NutritionSubnav />
        <AiBlockedBanner />
        <SetupNudge sections={['nutrition']} />
        <AiChatConnectNudge section="nutrition" />
        <AiKeyConnectNudge section="nutrition" />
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
