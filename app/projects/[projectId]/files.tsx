import { useLocalSearchParams } from 'expo-router';

import { FilesScreen } from '@/features/workroom/screens/FilesScreen';

// Members only: the database returns not_found to anyone else.
export default function WorkroomFiles() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  return <FilesScreen key={String(projectId)} projectId={String(projectId)} />;
}
