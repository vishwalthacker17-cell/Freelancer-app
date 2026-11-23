import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AccountProvider, useAccount } from '@/features/auth';

// Route groups are declared protected per role. Stack.Protected removes a
// group from client navigation (and its history) when the guard is false.
// UX only: data access is enforced by Supabase RLS / Storage policies.
function RootStack() {
  const account = useAccount();
  const signedIn = account.status === 'signed_in';
  const role = account.role;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={role === 'freelancer'}>
        <Stack.Screen name="freelancer" />
      </Stack.Protected>
      <Stack.Protected guard={role === 'company'}>
        <Stack.Screen name="company" />
      </Stack.Protected>
      <Stack.Protected guard={role === 'admin'}>
        <Stack.Screen name="admin" />
      </Stack.Protected>
      <Stack.Protected guard={role === 'freelancer' || role === 'company'}>
        <Stack.Screen name="projects/[projectId]" />
        <Stack.Screen name="onboarding/[step]" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AccountProvider>
        <StatusBar style="dark" />
        <RootStack />
      </AccountProvider>
    </SafeAreaProvider>
  );
}
