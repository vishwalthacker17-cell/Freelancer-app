import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { Icon, type IconName } from './Icon';
import { colors, radius, shadow, spacing, touchTarget, type as t } from '@/theme/tokens';

type State = PressableStateCallbackType & { hovered?: boolean };

/**
 * A tappable row for hubs and lists: a title, one line of explanation, an optional trailing status and a "›" that says
 * "opens a page". The whole row is the button (44px or taller) and is labelled with title and description.
 */
export function ListRow({ title, description, onPress, trailing, accessibilityLabel, icon }: { title: string; description?: string; onPress: () => void; trailing?: ReactNode; accessibilityLabel?: string; /** Optional leading icon in a tinted tile (decorative). */ icon?: IconName }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (description ? `${title}. ${description}` : title)}
      onPress={onPress}
      style={(s: State) => [styles.row, s.hovered && styles.hover, s.pressed && styles.hover]}
    >
      {icon ? (
        <View style={styles.iconTile}>
          <Icon name={icon} size="md" color={colors.accentOnTint} />
        </View>
      ) : null}
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        {description ? <Text style={styles.desc}>{description}</Text> : null}
      </View>
      {trailing}
      <Icon name="chevronRight" size="md" color={colors.textMuted} />
    </Pressable>
  );
}

/** A titled group of rows on one card (hairline dividers between rows). */
export function ListGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      {title ? <Text accessibilityRole="header" style={styles.groupTitle}>{title}</Text> : null}
      <View style={styles.card}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  groupTitle: { fontSize: t.overline.size, lineHeight: t.overline.line, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6, paddingHorizontal: spacing.xs },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden', ...shadow.card },
  row: { minHeight: touchTarget + 16, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  hover: { backgroundColor: colors.surfaceMuted },
  text: { flex: 1, gap: 2 },
  title: { fontSize: t.body.size, lineHeight: t.body.line, fontWeight: '600', color: colors.text },
  desc: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
  iconTile: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.accentTint, alignItems: 'center', justifyContent: 'center' },
});
