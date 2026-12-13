import { Slot } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { CookTimerStack } from '@/src/features/timers/CookTimerStack';
import { colors } from '@/src/features/shell/theme';

export default function PublicRecipesLayout() {
  return (
    <View style={styles.root}>
      <CookTimerStack safeTop />
      <View style={styles.body}>
        <Slot />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1 },
});
