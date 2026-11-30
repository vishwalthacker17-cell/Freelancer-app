import { ThemeStudio } from './ThemeStudio';
import { Screen } from '@/components';
import { useAccount } from '@/features/auth';

/** Profile / Account settings → Appearance and layout (all screen sizes; the desktop "Customize" drawer shows the same studio). */
export function AppearanceScreen() {
  const account = useAccount();
  const company = account.status === 'signed_in' && account.role === 'company';
  return (
    <Screen
      crumbs={[company ? { label: 'Company profile', href: '/company/profile' } : { label: 'Profile', href: '/freelancer/accounts' }, { label: 'Settings: appearance and layout' }]}
      title="Appearance and layout" subtitle="Choose your theme, light or dark mode, layout and density. Saved on this device." eyebrow="Settings" width="reading">
      <ThemeStudio />
    </Screen>
  );
}
