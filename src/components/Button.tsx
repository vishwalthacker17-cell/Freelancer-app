import { ActivityIndicator, Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { Icon, type IconName } from './Icon';
import { webMotion } from './Motion';
import { colors, controlHeight, radius, shadow, spacing, type as t } from '@/theme/tokens';

type Variant = 'primary' | 'secondary' | 'subtle' | 'danger' | 'dangerOutline' | 'ghost';

type Props = {
  label: string;
  onPress: () => void;
  /**
   * Hierarchy: primary = the one main action on a view; secondary = other actions (outlined); subtle = a supporting
   * action that should still read as clickable (cobalt tint); ghost = low-emphasis/inline; danger = destructive
   * (always confirmed by the caller); dangerOutline = destructive but not the main action.
   */
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  /** Tighter horizontal padding for toolbars (the 44px touch height is kept). */
  compact?: boolean;
  /** Optional leading (or trailing) icon. Decorative: the label always carries the meaning. */
  icon?: IconName;
  iconPosition?: 'start' | 'end';
  /** md (44px, default, touch) or sm (36px) for dense desktop toolbars and table rows only. */
  size?: 'md' | 'sm';
  /** Stretch to the container width (stacked actions on phones, sticky panels). */
  fullWidth?: boolean;
};

type State = PressableStateCallbackType & { hovered?: boolean };

/** Button. While `loading` it ignores presses (guards against double-tap). Pressed and hover states change colour, not opacity. */
export function Button({ label, onPress, variant = 'primary', loading = false, disabled = false, accessibilityLabel, compact = false, icon, iconPosition = 'start', size = 'md', fullWidth = false }: Props) {
  const inactive = disabled || loading;
  const fg = labelColor[variant];
  return (
    <Pressable
      {...webMotion({ fhPress: '1' })}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      hitSlop={size === 'sm' ? 4 : undefined}
      style={(s: State) => [
        styles.base,
        size === 'sm' && styles.small,
        compact && styles.compact,
        fullWidth && styles.full,
        variantStyles[variant],
        s.hovered && !inactive ? hoverStyles[variant] : null,
        s.pressed && !inactive ? pressedStyles[variant] : null,
        inactive && styles.inactive,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={[styles.content, iconPosition === 'end' && styles.reverse]}>
          {icon ? <Icon name={icon} size={size === 'sm' ? 'sm' : 18} color={fg} /> : null}
          <Text style={[styles.label, size === 'sm' && styles.labelSmall, { color: fg }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: controlHeight.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  small: { minHeight: controlHeight.sm, paddingVertical: spacing.xs, paddingHorizontal: spacing.md, borderRadius: radius.sm },
  compact: { paddingHorizontal: spacing.sm + 2 },
  full: { alignSelf: 'stretch' },
  inactive: { opacity: 0.5 },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  reverse: { flexDirection: 'row-reverse' },
  label: { fontSize: t.label.size + 1, lineHeight: t.label.line, fontWeight: '600', textAlign: 'center' },
  labelSmall: { fontSize: t.label.size, lineHeight: t.label.line },
});

const labelColor: Record<Variant, string> = {
  primary: colors.onAccent,
  danger: colors.onAccent,
  dangerOutline: colors.danger,
  secondary: colors.text,
  subtle: colors.accentOnTint,
  ghost: colors.accent,
};

const variantStyles = StyleSheet.create({
  primary: { backgroundColor: colors.accent, borderColor: colors.accent, ...shadow.glow, shadowOpacity: 0.22 },
  secondary: { backgroundColor: colors.surface, borderColor: colors.borderStrong },
  subtle: { backgroundColor: colors.accentTint, borderColor: colors.accentTint },
  danger: { backgroundColor: colors.danger, borderColor: colors.danger },
  dangerOutline: { backgroundColor: colors.surface, borderColor: colors.danger },
  ghost: { backgroundColor: 'transparent', borderColor: 'transparent' },
});

const hoverStyles = StyleSheet.create({
  primary: { backgroundColor: colors.accentPressed, borderColor: colors.accentPressed },
  secondary: { backgroundColor: colors.surfaceMuted },
  subtle: { borderColor: colors.accent },
  danger: { opacity: 0.92 },
  dangerOutline: { backgroundColor: colors.dangerTint },
  ghost: { backgroundColor: colors.accentTint },
});

const pressedStyles = StyleSheet.create({
  primary: { backgroundColor: colors.accentPressed, borderColor: colors.accentPressed },
  secondary: { backgroundColor: colors.surfaceMuted, borderColor: colors.text },
  subtle: { borderColor: colors.accentPressed },
  danger: { opacity: 0.85 },
  dangerOutline: { backgroundColor: colors.dangerTint },
  ghost: { backgroundColor: colors.accentTint },
});
