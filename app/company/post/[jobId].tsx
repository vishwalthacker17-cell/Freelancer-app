import { useLocalSearchParams } from 'expo-router';

import { JobWizard } from '@/features/job-posting/screens/JobWizard';

// Edit a draft, or an open post nobody has applied to. The server refuses anything else.
export default function EditPost() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  return <JobWizard key={String(jobId)} jobId={String(jobId)} />;
}
