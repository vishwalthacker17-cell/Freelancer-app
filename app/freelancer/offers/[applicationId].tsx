import { useLocalSearchParams } from 'expo-router';

import { OfferDetailScreen } from '@/features/applications/screens/OfferDetailScreen';

// One of the freelancer's own applications. The server answers `not_found` for anyone else's.
export default function OfferDetail() {
  const { applicationId } = useLocalSearchParams<{ applicationId: string }>();
  return <OfferDetailScreen key={String(applicationId)} applicationId={String(applicationId)} />;
}
