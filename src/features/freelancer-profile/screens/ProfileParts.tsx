import { useRouter } from 'expo-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';

import { VISIBILITY_OPTIONS } from '../validation';
import { Button, ChoiceGroup, Screen } from '@/components';
import type { ContentVisibility } from '@/lib/supabase/database.types';
import { colors, type as t } from '@/theme/tokens';

export const PROFILE_HUB = '/freelancer/accounts/profile';

/** Page chrome for the profile sections that are not onboarding steps. */
export function SectionFrame({ title, subtitle, backTo = PROFILE_HUB, backLabel = 'Back to profile', actions, width = 'form', children }: { title: string; subtitle?: string; backTo?: string; backLabel?: string; actions?: ReactNode; width?: 'form' | 'page'; children: ReactNode }) {
  const router = useRouter();
  return (
    <Screen title={title} subtitle={subtitle} width={width} actions={actions} crumbs={[{ label: 'Profile', href: '/freelancer/accounts' }, ...(backTo === PROFILE_HUB ? [{ label: 'Edit profile', href: PROFILE_HUB as never }] : backTo !== '/freelancer/accounts' ? [{ label: backLabel.replace(/^Back to /, '').replace(/^./, (ch) => ch.toUpperCase()), href: backTo as never }] : []), { label: title }]}>
      {children}
      <Button label={backLabel} variant="ghost" onPress={() => router.replace(backTo as never)} />
    </Screen>
  );
}

/** Mounted flag so async handlers never set state after the screen is gone. */
export function useMountedRef() {
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);
  return mounted;
}

export function VisibilityField({ label, value, onChange }: { label: string; value: ContentVisibility; onChange: (v: ContentVisibility) => void }) {
  return <ChoiceGroup<ContentVisibility> label={label} value={value} onChange={onChange} options={VISIBILITY_OPTIONS} />;
}

/** The trust label shown next to every piece of user-submitted material. */
export const FREELANCER_SUPPLIED = 'Freelancer supplied';
export const SUPPLIED_NOTE = 'Everything here is freelancer supplied. The marketplace has not verified it.';

export function SuppliedNote() {
  return <Text style={styles.small}>{SUPPLIED_NOTE}</Text>;
}

const styles = StyleSheet.create({ small: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted } });
