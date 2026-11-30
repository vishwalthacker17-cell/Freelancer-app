import { ModerationQueue } from '@/features/reports/screens/ModerationQueue';

// Moderator accounts only (the layout guard is UX; the database refuses everyone else).
export default function ReportQueue() {
  return <ModerationQueue />;
}
