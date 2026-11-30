import { useLocalSearchParams } from 'expo-router';

import { ModerationDetail } from '@/features/reports/screens/ModerationDetail';

export default function ReportDetail() {
  const { reportId } = useLocalSearchParams<{ reportId: string }>();
  return <ModerationDetail key={String(reportId)} reportId={String(reportId)} />;
}
