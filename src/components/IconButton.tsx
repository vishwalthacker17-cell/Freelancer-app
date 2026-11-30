import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type PressableStateCallbackType } from 'react-native';

import { Icon, type IconName } from './Icon';
import { colors, radius, touchTarget } from '@/theme/tokens';

type State = PressableStateCallbackType & { hovered?: boolean };

/**
 * An icon-only button (top bar actions). The accessible name is REQUIRED because there is no visible text; an optional
 * `badge` (for example an unread count) is drawn over the corner and must also be part of the label.
 */
export function IconButton({ icon, accessibilityLabel, onPress, badge, color = colors.textMuted, expanded }: {
  icon: IconName;
  accessibilityLabel: string;
  onPress: () => void;
  badge?: ReactNode;
  color?: string;
  /** For buttons that open a menu. */
  expanded?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      style={(s: State) => [styles.base, s.hovered && styles.hover, s.pressed && styles.pressed]}
    >
      <Icon name={icon} size="md" color={color} />
      {badge ? <View style={styles.badge} pointerEvents="none">{badge}</View> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { width: touchTarget, height: touchTarget, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  hover: { backgroundColor: colors.surfaceMuted },
  pressed: { backgroundColor: colors.border },
  badge: { position: 'absolute', top: 6, right: 4 },
});
