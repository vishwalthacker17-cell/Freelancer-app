import { useLocalSearchParams } from 'expo-router';

import { ActivityScreen } from '@/features/workroom/screens/ActivityScreen';

// Members only: the database returns not_found to anyone else.
export default function WorkroomActivity() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  return <ActivityScreen key={String(projectId)} projectId={String(projectId)} />;
}
