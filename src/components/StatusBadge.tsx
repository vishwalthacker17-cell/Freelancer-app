import { StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from './Icon';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

type Props = {
  /** Always show a text label: status must never rely on colour alone. */
  label: string;
  tone?: StatusTone;
  /** md (default) or sm for dense rows and tables. */
  size?: 'md' | 'sm';
};

// A glyph (icon) accompanies the colour so tone is also conveyed non-chromatically; the text label carries the meaning.
const glyph: Record<StatusTone, IconName> = { neutral: 'neutral', info: 'info', success: 'success', warning: 'warning', danger: 'error' };

// Text on its own tint: every pair is checked for 4.5:1 by the design-token tests.
const toneStyle: Record<StatusTone, { fg: string; bg: string }> = {
  neutral: { fg: colors.textMuted, bg: colors.surfaceMuted },
  info: { fg: colors.info, bg: colors.infoTint },
  success: { fg: colors.success, bg: colors.successTint },
  warning: { fg: colors.warning, bg: colors.warningTint },
  danger: { fg: colors.danger, bg: colors.dangerTint },
};

/**
 * Generic status badge. Feature code maps its own enums to (label, tone) with the exact user-facing labels;
 * this component deliberately knows nothing about verification or application semantics.
 */
export function StatusBadge({ label, tone = 'neutral', size = 'md' }: Props) {
  const c = toneStyle[tone];
  return (
    <View accessible accessibilityLabel={label} style={[styles.badge, size === 'sm' && styles.small, { backgroundColor: c.bg }]}>
      <Icon name={glyph[tone]} size={size === 'sm' ? 12 : 'xs'} color={c.fg} />
      <Text style={[styles.text, { color: c.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs + 1, paddingHorizontal: spacing.sm + 2, paddingVertical: 3, borderRadius: radius.pill },
  small: { paddingHorizontal: spacing.sm, paddingVertical: 2 },
  text: { fontSize: t.caption.size, lineHeight: t.caption.line, fontWeight: '600' },
});
