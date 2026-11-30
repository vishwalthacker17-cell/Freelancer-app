import { useLocalSearchParams } from 'expo-router';

import { DiscussionScreen } from '@/features/workroom/screens/DiscussionScreen';

// Members only: the database returns not_found to anyone else.
export default function WorkroomDiscussion() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  return <DiscussionScreen key={String(projectId)} projectId={String(projectId)} />;
}
