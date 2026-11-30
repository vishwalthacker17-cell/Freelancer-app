import { useRouter } from 'expo-router';

import { VerifyEmailPanel } from '@/features/auth/screens/StateScreens';

// Post-sign-up "check your email" state. The address lives in memory only
// (never in the URL); a refresh simply asks for it again before resending.
export default function VerifyEmail() {
  const router = useRouter();
  return <VerifyEmailPanel onBackToLogin={() => router.replace('/login')} />;
}
