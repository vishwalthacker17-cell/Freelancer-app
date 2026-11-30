import { useLocalSearchParams } from 'expo-router';

import { ApplyScreen } from '@/features/applications/screens/ApplyScreen';

// Apply flow. The database re-checks every rule when the application is submitted.
export default function Apply() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  return <ApplyScreen key={String(jobId)} jobId={String(jobId)} />;
}
