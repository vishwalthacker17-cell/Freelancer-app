import type { ComponentType } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AccountProvider, useAccount } from '@/features/auth';
import { useDemoRole } from '@/features/demo/demoMode';
import { AccountErrorScreen, SessionLoading, VerifyEmailPanel } from '@/features/auth/screens/StateScreens';
import { ConfigGate } from '@/shell';
import { installAppearance, useAppearance } from '@/theme/appearance';
import { installWebGlobals } from '@/theme/webGlobals';

// WORKOLA DEMO PREVIEW panel (src/features/demo/). Loaded only in development or when EXPO_PUBLIC_WORKOLA_DEMO_MODE is
// "true" at build time; otherwise both values are constants and the bundler drops the module (and the in-browser demo
// engine and fixtures with it) from the build.
let DemoPreviewPanel: ComponentType | null = null;
// Literal comparison on purpose: Expo inlines the value at build time, so a build without the flag folds this to `false`.
if (__DEV__ || process.env.EXPO_PUBLIC_WORKOLA_DEMO_MODE === 'true') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- a conditional require keeps the preview out of builds that do not enable it
  DemoPreviewPanel = (require('@/features/demo/DemoPreviewPanel') as typeof import('@/features/demo/DemoPreviewPanel')).DemoPreviewPanel;
}

// Route access is derived from the TRUSTED account state (session + the user's
// own `profiles` row): never from local storage, user metadata or URL params.
// Stack.Protected removes a group from client navigation (and its history) when
// its guard is false. This shapes the UI only; Row Level Security and server
// checks are what actually protect data.
function RootStack() {
  const account = useAccount();

  if (account.status === 'loading') return <SessionLoading />;
  if (account.status === 'error') return <AccountErrorScreen />;
  if (account.status === 'signed_in' && !account.emailVerified) return <VerifyEmailPanel />;

  const signedIn = account.status === 'signed_in';
  const role = account.role;
  const recovery = signedIn && account.recovery;
  const complete = signedIn && account.onboardingStep === 'complete';
  const normal = signedIn && !recovery; // signed in and not in a password-recovery session

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={recovery}>
        <Stack.Screen name="update-password" />
      </Stack.Protected>
      <Stack.Protected guard={normal && role !== 'admin' && !complete}>
        <Stack.Screen name="onboarding/[step]" />
      </Stack.Protected>
      {/* Dashboard first: role areas no longer wait for onboarding (UX only; RLS and server checks protect data). */}
      <Stack.Protected guard={normal && role === 'freelancer'}>
        <Stack.Screen name="freelancer" />
      </Stack.Protected>
      <Stack.Protected guard={normal && role === 'company'}>
        <Stack.Screen name="company" />
      </Stack.Protected>
      <Stack.Protected guard={normal && role === 'admin'}>
        <Stack.Screen name="admin" />
      </Stack.Protected>
      <Stack.Protected guard={normal && (role === 'freelancer' || role === 'company')}>
        <Stack.Screen name="projects/[projectId]" />
      </Stack.Protected>
    </Stack>
  );
}

function ThemedStatusBar() {
  return <StatusBar style={useAppearance().mode === 'dark' ? 'light' : 'dark'} />;
}

export default function RootLayout() {
  const demoRole = useDemoRole();
  installWebGlobals(); // focus ring, line height and reduced motion on web; a no-op on native
  installAppearance(); // the saved theme, mode and layout (web); defaults on native
  return (
    <SafeAreaProvider>
      <ConfigGate>
        {/* Entering or leaving the demo preview remounts the account state on the matching (demo or real) client. */}
        <AccountProvider key={demoRole ? 'demo-preview' : 'real'}>
          <ThemedStatusBar />
          <RootStack />
          {DemoPreviewPanel ? <DemoPreviewPanel /> : null}
        </AccountProvider>
      </ConfigGate>
    </SafeAreaProvider>
  );
}
