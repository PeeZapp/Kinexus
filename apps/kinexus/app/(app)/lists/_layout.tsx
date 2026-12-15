import { Slot } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AiKeyConnectNudge } from '@/src/features/ai/AiKeyConnectNudge';
import { AiChatConnectNudge } from '@/src/features/connectors/AiChatConnectNudge';
import { SetupNudge } from '@/src/features/onboarding/SetupNudge';
import { HouseholdGate } from '@/src/features/household/HouseholdGate';
import { ListsBackProvider } from '@/src/features/stash/ListsBackContext';
import { StashSubnav } from '@/src/features/stash/StashSubnav';
import { colors } from '@/src/features/shell/theme';

export default function ListsLayout() {
  return (
    <HouseholdGate module="Lists">
      <ListsBackProvider>
        <View style={styles.root}>
          <StashSubnav />
          <SetupNudge sections={['lists']} />
          <AiChatConnectNudge section="lists" />
          <AiKeyConnectNudge section="lists" />
          <View style={styles.body}>
            <Slot />
          </View>
        </View>
      </ListsBackProvider>
    </HouseholdGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1 },
});
