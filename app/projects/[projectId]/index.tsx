import { useLocalSearchParams } from 'expo-router';

import { OverviewScreen } from '@/features/workroom/screens/OverviewScreen';

// Members only: the database returns not_found to anyone else.
export default function WorkroomOverview() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  return <OverviewScreen key={String(projectId)} projectId={String(projectId)} />;
}
