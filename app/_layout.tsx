import type { ComponentType } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AccountProvider, useAccount } from '@/features/auth';
import { AccountErrorScreen, SessionLoading, VerifyEmailPanel } from '@/features/auth/screens/StateScreens';
import { ConfigGate } from '@/shell';
import { installAppearance, useAppearance } from '@/theme/appearance';
import { installWebGlobals } from '@/theme/webGlobals';

// DEV PREVIEW switcher (development only; see src/dev/devPreview.ts). Inside `if (__DEV__)` so production bundles,
// where __DEV__ is false, do not include the module at all.
let DevPreviewBar: ComponentType | null = null;
if (__DEV__) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- a conditional require keeps the dev-only module out of production bundles
  DevPreviewBar = (require('@/dev/DevPreviewBar') as typeof import('@/dev/DevPreviewBar')).DevPreviewBar;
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
      <Stack.Protected guard={normal && role === 'freelancer' && complete}>
        <Stack.Screen name="freelancer" />
      </Stack.Protected>
      <Stack.Protected guard={normal && role === 'company' && complete}>
        <Stack.Screen name="company" />
      </Stack.Protected>
      <Stack.Protected guard={normal && role === 'admin'}>
        <Stack.Screen name="admin" />
      </Stack.Protected>
      <Stack.Protected guard={normal && (role === 'freelancer' || role === 'company') && complete}>
        <Stack.Screen name="projects/[projectId]" />
      </Stack.Protected>
    </Stack>
  );
}

function ThemedStatusBar() {
  return <StatusBar style={useAppearance().mode === 'dark' ? 'light' : 'dark'} />;
}

export default function RootLayout() {
  installWebGlobals(); // focus ring, line height and reduced motion on web; a no-op on native
  installAppearance(); // the saved theme, mode and layout (web); defaults on native
  return (
    <SafeAreaProvider>
      <ConfigGate>
        <AccountProvider>
          <ThemedStatusBar />
          <RootStack />
          {DevPreviewBar ? <DevPreviewBar /> : null}
        </AccountProvider>
      </ConfigGate>
    </SafeAreaProvider>
  );
}
