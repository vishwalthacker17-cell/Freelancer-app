import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from './Icon';
import { webMotion } from './Motion';
import { colors, radius, spacing, touchTarget, type as t } from '@/theme/tokens';

/**
 * An active filter: tint, accent text and an explicit close (×) icon so removal is visible without hover. The whole chip is the
 * remove button (44px tall touch area via hitSlop), and it is labelled for screen readers.
 */
export function FilterChip({ label, onRemove, accessibilityLabel }: { label: string; onRemove: () => void; accessibilityLabel?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? `Remove filter: ${label}`} onPress={onRemove} hitSlop={6} style={styles.chip}>
      <Text style={styles.text} numberOfLines={1}>{label}</Text>
      <Icon name="close" size="xs" color={colors.accentOnTint} />
    </Pressable>
  );
}

/** A small read-only fact (skill, location, job type). Neutral on purpose: colour is kept for status and action. */
type TagTone = 'neutral' | 'accent' | 'teal' | 'gold' | 'coral' | 'indigo';
const tagTone: Record<TagTone, { bg: string; fg: string }> = {
  neutral: { bg: colors.surfaceMuted, fg: colors.text },
  accent: { bg: colors.accentTint, fg: colors.accentOnTint },
  teal: { bg: colors.tealTint, fg: colors.tealOnTint },
  gold: { bg: colors.goldTint, fg: colors.goldOnTint },
  coral: { bg: colors.coralTint, fg: colors.coralOnTint },
  indigo: { bg: colors.indigoTint, fg: colors.indigoOnTint },
};

/** A small descriptive label (skill, work mode, job type). Tone is decoration only; the text carries the meaning. */
export function Tag({ label, tone = 'neutral', icon }: { label: string; tone?: TagTone; icon?: IconName }) {
  const c = tagTone[tone];
  return (
    <View style={[styles.tag, { backgroundColor: c.bg }]}>
      {icon ? <Icon name={icon} size={12} color={c.fg} /> : null}
      <Text style={[styles.tagText, { color: c.fg }]}>{label}</Text>
    </View>
  );
}

/**
 * A row of mutually exclusive views (for example Draft / Open / Closed). The selected tab has a tint, a thicker accent
 * border and bold text; the count is part of the label so the number is text, not colour.
 */
export function SegmentTabs({ options, value, onChange, accessibilityLabel }: { options: { key: string; label: string }[]; value: string; onChange: (key: string) => void; accessibilityLabel: string }) {
  return (
    <View accessibilityRole="tablist" accessibilityLabel={accessibilityLabel} style={styles.tabs}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} onPress={() => onChange(o.key)} {...webMotion({ fhTab: on ? 'on' : 'off' })} style={[styles.tab, on && styles.tabOn]}>
            <Text style={[styles.tabText, on && styles.tabTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tab: { minHeight: touchTarget, paddingHorizontal: spacing.lg, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  tabOn: { backgroundColor: colors.accent, borderColor: colors.accent, borderWidth: 2, paddingHorizontal: spacing.lg - 1 },
  tabText: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.text },
  tabTextOn: { color: colors.onAccent, fontWeight: '700' },
  chip: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.accentTint, borderWidth: 1, borderColor: colors.accent, maxWidth: '100%' },
  text: { flexShrink: 1, fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.accentOnTint },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm + 2, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
  tagText: { fontSize: t.caption.size, lineHeight: t.caption.line, fontWeight: '500', color: colors.text },
});
