import { useLocalSearchParams } from 'expo-router';

import { TasksScreen } from '@/features/workroom/screens/TasksScreen';

// Members only: the database returns not_found to anyone else.
export default function WorkroomTasks() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  return <TasksScreen key={String(projectId)} projectId={String(projectId)} />;
}
