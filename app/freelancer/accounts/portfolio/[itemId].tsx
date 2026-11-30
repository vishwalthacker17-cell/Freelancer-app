import { useLocalSearchParams } from 'expo-router';

import { PortfolioEditor } from '@/features/freelancer-profile/screens/PortfolioEditor';

// `new` creates a project; a uuid edits one of the caller's own (RLS decides).
export default function PortfolioItemScreen() {
  const { itemId } = useLocalSearchParams<{ itemId: string }>();
  return <PortfolioEditor itemId={String(itemId)} />;
}
