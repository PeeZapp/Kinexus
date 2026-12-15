import { Redirect, Slot, usePathname } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { FirstRunPrompt } from '@/src/features/onboarding/FirstRunPrompt';
import { OnboardingProvider } from '@/src/features/onboarding/progress';
import { SetupReturnRedirect } from '@/src/features/onboarding/step-context';
import { AppChrome } from '@/src/features/shell/AppChrome';
import { colors } from '@/src/features/shell/theme';
import { useAuth } from '@/src/lib/auth';
import { rememberAuthReturn } from '@/src/lib/auth-return';

export default function AppGroupLayout() {
  const { user, isReady } = useAuth();
  const pathname = usePathname();

  if (!isReady) {
    return (
      <View style={styles.boot}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!user) {
    const search =
      typeof window !== 'undefined' && typeof window.location?.search === 'string' ? window.location.search : '';
    rememberAuthReturn(`${pathname}${search}`);
    return <Redirect href="/sign-in" />;
  }

  return (
    <OnboardingProvider>
      <AppChrome>
        <Slot />
      </AppChrome>
      <FirstRunPrompt />
      <SetupReturnRedirect />
    </OnboardingProvider>
  );
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
});
