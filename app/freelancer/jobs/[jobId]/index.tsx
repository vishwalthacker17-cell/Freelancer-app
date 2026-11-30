import { useLocalSearchParams } from 'expo-router';

import { parseJobViewSource } from '@/features/analytics/jobViewSource';
import { JobDetailView } from '@/features/discovery/screens/JobDetailView';

// One job as a freelancer may read it. The server answers `not_found` for anything not visible to them.
// `from` only says which list opened it (a fixed code for the job_viewed analytics event).
export default function JobDetail() {
  const { jobId, from } = useLocalSearchParams<{ jobId: string; from?: string }>();
  return <JobDetailView key={String(jobId)} jobId={String(jobId)} source={parseJobViewSource(from)} />;
}
