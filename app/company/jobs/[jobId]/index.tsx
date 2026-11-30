import { useLocalSearchParams } from 'expo-router';

import { ManageJob } from '@/features/job-posting/screens/ManageJob';

// One post. The server returns `not_found` unless this company owns it.
export default function ManageJobScreen() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  return <ManageJob key={String(jobId)} jobId={String(jobId)} />;
}
