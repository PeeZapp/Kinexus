import { DarkTheme, ErrorBoundary as RouterErrorBoundary, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { ShareIntentProvider } from 'expo-share-intent';
import 'react-native-reanimated';

import { TimersRoot } from '@/src/features/timers/TimersRoot';
import { AuthProvider } from '@/src/lib/auth';
import { AiStatusProvider } from '@/src/lib/ai-status-context';
import { ExperienceProvider } from '@/src/lib/experience-mode';
import { HouseholdProvider } from '@/src/lib/household';
import { QueryProvider } from '@/src/lib/query';
import '@/src/lib/silence-wallet-extensions';
import { installStaleBundleRecovery, recoverFromStaleBundle } from '@/src/lib/stale-bundle-recovery';

installStaleBundleRecovery();

/** A stale build after a deploy ("Requiring unknown module") reloads onto the new build instead of erroring. */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  const [reloading] = useState(() => recoverFromStaleBundle(props.error));
  if (reloading) return <View style={{ flex: 1, backgroundColor: '#0B1016' }} />;
  return <RouterErrorBoundary {...props} />;
}

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  return (
    <ShareIntentProvider options={{ disabled: Platform.OS === 'web', resetOnBackground: true }}>
      <ThemeProvider value={DarkTheme}>
        <AuthProvider>
          <QueryProvider>
            <HouseholdProvider>
              <AiStatusProvider>
                <ExperienceProvider>
                  <TimersRoot>
                    <StatusBar style="light" />
                    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#0B1016' } }}>
                      <Stack.Screen name="index" />
                      <Stack.Screen name="(auth)" />
                      <Stack.Screen name="(app)" />
                      <Stack.Screen name="(staff)" />
                      <Stack.Screen name="auth/callback" />
                      <Stack.Screen name="oauth/consent" />
                      <Stack.Screen name="privacy" />
                      <Stack.Screen name="terms" />
                      <Stack.Screen name="data-deletion" />
                      <Stack.Screen name="support" />
                      <Stack.Screen name="invite/[token]" />
                      <Stack.Screen name="share" />
                      <Stack.Screen name="u/[key]" />
                      <Stack.Screen name="shareintent" />
                      <Stack.Screen name="import" />
                      <Stack.Screen name="recipes" />
                      <Stack.Screen name="https/[...slug]" />
                      <Stack.Screen name="http/[...slug]" />
                    </Stack>
                  </TimersRoot>
                </ExperienceProvider>
              </AiStatusProvider>
            </HouseholdProvider>
          </QueryProvider>
        </AuthProvider>
      </ThemeProvider>
    </ShareIntentProvider>
  );
}
