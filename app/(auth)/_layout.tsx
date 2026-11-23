import { Stack } from 'expo-router';

// Signed-in users never reach this group: the root layout protects it with
// Stack.Protected (guard = signed out).
export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
