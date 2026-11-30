import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type PressableStateCallbackType } from 'react-native';

import { webMotion } from './Motion';
import { useAppearance } from '@/theme/appearance';
import { colors, radius, shadow, spacing } from '@/theme/tokens';

type Tone = 'default' | 'muted' | 'accent' | 'highlight' | 'ink';

type Props = {
  children: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  /**
   * default: white panel; muted: quiet panel for secondary information; accent: highlighted next step (cobalt tint);
   * highlight: warm emphasis for "featured / new" (gold tint, use sparingly); ink: deep brand panel (light text inside).
   */
  tone?: Tone;
  /** Inner spacing: none (tables, media), sm (dense lists), md (default), lg (hero and summary panels). */
  padding?: 'none' | 'sm' | 'md' | 'lg';
};

type State = PressableStateCallbackType & { hovered?: boolean };

/** Surface container: a hairline border and a very light shadow; becomes a pressable (with a hover lift) when `onPress` is given. */
export function Card({ children, onPress, accessibilityLabel, tone = 'default', padding = 'md' }: Props) {
  const dense = useAppearance().current.density === 'compact';
  const base = [styles.card, toneStyles[tone], paddingStyles[padding], dense && padding !== 'none' ? denseStyles[padding] : null];
  if (onPress) {
    return (
      <Pressable {...webMotion({ fhHover: 'lift' })} accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={(s: State) => [...base, s.hovered && styles.hovered, s.pressed && styles.pressed]}>
        {children}
      </Pressable>
    );
  }
  return <View style={base}>{children}</View>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, gap: spacing.sm, ...shadow.card },
  hovered: { ...shadow.hover, borderColor: colors.borderStrong },
  pressed: { backgroundColor: colors.surfaceMuted },
});

/** Compact density: tighter inner spacing (text sizes are unchanged). */
const denseStyles = StyleSheet.create({
  sm: { padding: spacing.sm, gap: spacing.xs + 2 },
  md: { padding: spacing.md, gap: spacing.xs + 2 },
  lg: { padding: spacing.lg, gap: spacing.sm },
});

const paddingStyles = StyleSheet.create({
  none: { padding: 0, overflow: 'hidden' },
  sm: { padding: spacing.md },
  md: { padding: spacing.lg },
  lg: { padding: spacing.xl, gap: spacing.md },
});

const toneStyles = StyleSheet.create({
  default: { backgroundColor: colors.surface },
  muted: { backgroundColor: colors.surfaceMuted, shadowOpacity: 0, elevation: 0 },
  accent: { backgroundColor: colors.accentTint, borderColor: colors.accentTint },
  highlight: { backgroundColor: colors.goldTint, borderColor: colors.goldTint },
  ink: { backgroundColor: colors.ink, borderColor: colors.ink },
});
