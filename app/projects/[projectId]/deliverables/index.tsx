import { useLocalSearchParams } from 'expo-router';

import { DeliverablesScreen } from '@/features/workroom/screens/DeliverablesScreen';

// Members only: the database returns not_found to anyone else.
export default function WorkroomDeliverables() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  return <DeliverablesScreen key={String(projectId)} projectId={String(projectId)} />;
}
