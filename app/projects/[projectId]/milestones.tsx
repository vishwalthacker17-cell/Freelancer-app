import { useLocalSearchParams } from 'expo-router';

import { MilestonesScreen } from '@/features/workroom/screens/MilestonesScreen';

// Members only: the database returns not_found to anyone else.
export default function WorkroomMilestones() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  return <MilestonesScreen key={String(projectId)} projectId={String(projectId)} />;
}
