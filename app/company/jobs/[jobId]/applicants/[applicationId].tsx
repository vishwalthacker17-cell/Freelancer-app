import { useLocalSearchParams } from 'expo-router';

import { ApplicantDetailView } from '@/features/applicants/screens/ApplicantDetailView';

// One application. Reading it requires owning the job; ids in the URL grant nothing by themselves.
export default function ApplicantDetailScreen() {
  const { jobId, applicationId } = useLocalSearchParams<{ jobId: string; applicationId: string }>();
  return <ApplicantDetailView key={String(applicationId)} jobId={String(jobId)} applicationId={String(applicationId)} />;
}
