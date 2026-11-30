import { JobWizard } from '@/features/job-posting/screens/JobWizard';

// Add Post: a guided wizard. Drafts are saved on the server; publishing is gated by the
// database (ownership, completeness, deadline and the company verification policy).
export default function AddPost() {
  return <JobWizard jobId={null} />;
}
