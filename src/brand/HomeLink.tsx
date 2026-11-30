import { useRouter, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, type PressableStateCallbackType, type StyleProp, type ViewStyle } from 'react-native';

import { BRAND } from './brand';
import { webMotion } from '@/components/Motion';
import { useAccount, type Role } from '@/features/auth';

type State = PressableStateCallbackType & { hovered?: boolean };

const HOME: Record<Role, Href> = { freelancer: '/freelancer/home', company: '/company/home', admin: '/admin/reports' };

/**
 * Where the logo goes: signed out -> the public welcome page; signed in -> the dashboard of the account's OWN role,
 * read from the trusted account state (with the dev preview this is simply the demo account that is signed in, so
 * no role is changed or assumed). Accounts still in onboarding go to the root, which routes them to their next step.
 */
export function useHomeHref(): Href {
  const account = useAccount();
  if (account.status !== 'signed_in') return '/welcome';
  if (account.onboardingStep !== 'complete' && account.role !== 'admin') return '/';
  return HOME[account.role];
}

/** Makes the Workola logo a link home (role-aware), with a pointer cursor and a subtle hover. */
export function HomeLink({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const router = useRouter();
  const href = useHomeHref();
  const label = href === '/welcome' ? `${BRAND.name} home` : `${BRAND.name}: go to your dashboard`;
  return (
    <Pressable
      {...webMotion({ fhPress: '1' })}
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={() => router.navigate(href as never)} // client-side navigation; browser history records it
      style={(s: State) => [styles.link, style, s.hovered && styles.hover]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, flexShrink: 1, minWidth: 0 },
  hover: { opacity: 0.85 },
});
