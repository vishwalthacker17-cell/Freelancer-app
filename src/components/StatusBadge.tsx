import { StyleSheet, Text, View } from 'react-native';

import { colors, fontSize, radius, spacing } from '@/theme/tokens';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

type Props = {
  /** Always show a text label: status must never rely on colour alone. */
  label: string;
  tone?: StatusTone;
};

// A glyph accompanies the colour so tone is also conveyed non-visually/non-chromatically.
const glyph: Record<StatusTone, string> = {
  neutral: '•',
  info: 'i',
  success: '✓',
  warning: '!',
  danger: '✕',
};

const toneColor: Record<StatusTone, string> = {
  neutral: colors.textMuted,
  info: colors.accent,
  success: colors.success,
  warning: colors.warning,
  danger: colors.danger,
};

/**
 * Generic status badge. Feature code maps its own enums to (label, tone) with
 * the exact user-facing labels; this component deliberately knows nothing
 * about verification or application semantics.
 */
export function StatusBadge({ label, tone = 'neutral' }: Props) {
  const c = toneColor[tone];
  return (
    <View accessible accessibilityLabel={label} style={[styles.badge, { borderColor: c }]}>
      <Text style={[styles.glyph, { color: c }]}>{glyph[tone]}</Text>
      <Text style={[styles.text, { color: c }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  glyph: { fontSize: fontSize.caption, fontWeight: '700' },
  text: { fontSize: fontSize.caption, fontWeight: '600' },
});
