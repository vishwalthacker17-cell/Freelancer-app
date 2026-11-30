import { AuthCallbackScreen } from '@/features/auth/screens/AuthCallbackScreen';

// Where confirmation emails return to (allow-listed in Supabase Auth > URL Configuration). Public on purpose: it must
// work signed out (the link signs the user in) and right after sign-in; it never shows account data.
export default function AuthCallback() {
  return <AuthCallbackScreen />;
}
