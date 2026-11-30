import { useLocalSearchParams } from 'expo-router';

import { CompanyProfileScreen } from '@/features/applications/screens/CompanyProfileScreen';

// Public company page: never GSTIN, phone, e-mail or address.
export default function CompanyPreview() {
  const { companyId } = useLocalSearchParams<{ companyId: string }>();
  return <CompanyProfileScreen key={String(companyId)} companyId={String(companyId)} />;
}
