import { useLocalSearchParams } from 'expo-router';

import { type ApplicationStatusName } from '@/features/applicants/applicantDetail';
import { ApplicantList } from '@/features/applicants/screens/ApplicantList';

const STATUSES: ApplicationStatusName[] = ['applied', 'viewed', 'shortlisted', 'rejected', 'hired'];

// Applicants to one job. The server returns `not_found` unless this company owns the job.
// `?status=applied` (used by Company Home) opens straight onto one status tab.
export default function Applicants() {
  const { jobId, status } = useLocalSearchParams<{ jobId: string; status?: string }>();
  const initial = STATUSES.find((s) => s === status) ?? null;
  return <ApplicantList key={`${String(jobId)}:${initial ?? 'all'}`} jobId={String(jobId)} initialStatus={initial} />;
}
