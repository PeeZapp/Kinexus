import { Slot } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AiBlockedBanner } from '@/src/features/ai/AiBlockedBanner';
import { AiKeyConnectNudge } from '@/src/features/ai/AiKeyConnectNudge';
import { AiChatConnectNudge } from '@/src/features/connectors/AiChatConnectNudge';
import { SetupNudge } from '@/src/features/onboarding/SetupNudge';
import { HouseholdGate } from '@/src/features/household/HouseholdGate';
import { MealsSubnav } from '@/src/features/meals/MealsSubnav';
import { RecipeChromeProvider } from '@/src/features/meals/RecipeChromeContext';
import { MealsWeekProvider } from '@/src/features/meals/MealsWeekContext';
import { colors } from '@/src/features/shell/theme';

export default function MealsLayout() {
  return (
    <HouseholdGate module="Meals">
      <MealsWeekProvider>
        <RecipeChromeProvider>
          <View style={styles.root}>
            <MealsSubnav />
            <AiBlockedBanner />
            <SetupNudge sections={['meals', 'recipes']} />
            <AiChatConnectNudge section="meals" />
            <AiKeyConnectNudge section="meals" />
            <View style={styles.body}>
              <Slot />
            </View>
          </View>
        </RecipeChromeProvider>
      </MealsWeekProvider>
    </HouseholdGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1 },
});
