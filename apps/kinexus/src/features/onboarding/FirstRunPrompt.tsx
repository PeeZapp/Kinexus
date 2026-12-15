import { usePathname, useRouter, type Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Btn } from '@/src/features/household/ui';
import { AppModal } from '@/src/features/shell/AppModal';
import { colors, radius, space } from '@/src/features/shell/theme';

import { useOnboardingProgress } from './progress';

/** Shown once, on the first open after sign-up. */
export function FirstRunPrompt() {
  const router = useRouter();
  const pathname = usePathname();
  const { ready, progress, choose } = useOnboardingProgress();

  const visible = ready && progress.choice === null && !pathname.startsWith('/setup');

  return (
    <AppModal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityViewIsModal accessibilityRole="alert">
          <Text style={styles.icon}>👋</Text>
          <Text style={styles.title}>Welcome to Kinexus</Text>
          <Text style={styles.lede}>Set things up now, or explore on your own.</Text>
          <View style={styles.actions}>
            <Btn
              label="Set up with the wizard"
              onPress={() => {
                choose('wizard');
                router.push('/setup' as Href);
              }}
            />
            <Btn
              label="Skip for now"
              variant="ghost"
              onPress={() => {
                choose('skipped');
                router.replace('/settings' as Href);
              }}
            />
          </View>
        </View>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
  },
  sheet: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
  },
  icon: { fontSize: 40 },
  title: { color: colors.text, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  lede: { color: colors.textMuted, fontSize: 14, textAlign: 'center', marginBottom: space.xs },
  actions: { alignSelf: 'stretch', gap: space.xs },
});
