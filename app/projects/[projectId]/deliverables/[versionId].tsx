import { useLocalSearchParams } from 'expo-router';

import { DeliverableVersionScreen } from '@/features/workroom/screens/DeliverableVersionScreen';

// One specific version. Members only: anyone else gets not_found from the database.
export default function WorkroomDeliverableVersion() {
  const { projectId, versionId } = useLocalSearchParams<{ projectId: string; versionId: string }>();
  return <DeliverableVersionScreen key={String(versionId)} projectId={String(projectId)} versionId={String(versionId)} />;
}
