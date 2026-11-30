// Layout primitives for the redesign (Phase 1). They arrange existing content; they hold no data or business logic.
//  - SplitLayout: main column + side panel (filters, a sticky decision bar, a summary). Side-by-side on desktop,
//    stacked on tablet and phone (the aside goes first or last, as the screen decides).
//  - ResponsiveGrid: equal columns that wrap by a minimum column width (cards, stat tiles, portfolio thumbnails).
//  - SectionHeader: a section title with optional icon, supporting text and an action, used inside pages.
//  - StatCard: a count from real data with a label (dashboards). Never a score, percentage or invented number.
import { Children, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Card } from './Card';
import { Icon, type IconName } from './Icon';
import { useBreakpoint } from '@/shell/useBreakpoint';
import { useAppearance } from '@/theme/appearance';
import { colors, panel, radius, spacing, type as t } from '@/theme/tokens';

// `position: sticky` exists on web only; React Native's types do not list it, hence the narrow cast.
const stickyWeb: ViewStyle = Platform.OS === 'web' ? ({ position: 'sticky', top: spacing.lg } as unknown as ViewStyle) : {};

export function SplitLayout({ children, aside, asideWidth = 'aside', asidePosition = 'end', stackAsideFirst = false, stickyAside = true }: {
  children: ReactNode;
  aside: ReactNode;
  /** aside (340) for summary/decision panels, rail (280) for filter rails. */
  asideWidth?: keyof typeof panel;
  /** Desktop placement of the aside. */
  asidePosition?: 'start' | 'end';
  /** On tablet and phone, show the aside above the main content (e.g. a decision summary) instead of below. */
  stackAsideFirst?: boolean;
  /** Keep the aside in view while the main column scrolls (web desktop). */
  stickyAside?: boolean;
}) {
  const desktop = useBreakpoint() === 'desktop';
  if (!desktop) {
    return <View style={styles.stack}>{stackAsideFirst ? <>{aside}{children}</> : <>{children}{aside}</>}</View>;
  }
  const side = <View style={[styles.aside, { width: panel[asideWidth] }, stickyAside && stickyWeb]}>{aside}</View>;
  return (
    <View style={styles.row}>
      {asidePosition === 'start' ? side : null}
      <View style={styles.main}>{children}</View>
      {asidePosition === 'end' ? side : null}
    </View>
  );
}

export function ResponsiveGrid({ children, minColumnWidth = 280, maxColumnWidth, gap = spacing.lg }: {
  children: ReactNode;
  minColumnWidth?: number;
  /** Cap a column so one or two items never stretch across a wide screen (default 1.75 x the minimum). */
  maxColumnWidth?: number;
  gap?: number;
}) {
  // flexBasis + grow gives equal, wrapping columns without measuring the container; maxWidth stops a lone item from
  // filling the whole row on wide screens.
  const max = maxColumnWidth ?? Math.round(minColumnWidth * 1.75);
  const dense = useAppearance().current.density === 'compact';
  return (
    <View style={[styles.grid, { gap: dense ? Math.round(gap * 0.66) : gap }]}>
      {Children.toArray(children).map((child, i) => (
        <View key={i} style={{ flexGrow: 1, flexShrink: 1, flexBasis: minColumnWidth, minWidth: Math.min(minColumnWidth, 240), maxWidth: max }}>
          {child}
        </View>
      ))}
    </View>
  );
}

export function SectionHeader({ title, subtitle, icon, action }: { title: string; subtitle?: string; icon?: IconName; action?: ReactNode }) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionTitleRow}>
        {icon ? <Icon name={icon} size="md" color={colors.accent} /> : null}
        <View style={styles.sectionText}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
          {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
        </View>
      </View>
      {action}
    </View>
  );
}

type StatTone = 'accent' | 'teal' | 'gold' | 'coral' | 'indigo' | 'neutral';
const statTone: Record<StatTone, { fg: string; bg: string }> = {
  accent: { fg: colors.accentOnTint, bg: colors.accentTint },
  teal: { fg: colors.tealOnTint, bg: colors.tealTint },
  gold: { fg: colors.goldOnTint, bg: colors.goldTint },
  coral: { fg: colors.coralOnTint, bg: colors.coralTint },
  indigo: { fg: colors.indigoOnTint, bg: colors.indigoTint },
  neutral: { fg: colors.textMuted, bg: colors.surfaceMuted },
};

/** A real count with a label. Pass `value` only from data the server returned; omit the card when the count is unknown. */
export function StatCard({ label, value, icon, tone = 'accent', hint, onPress }: { label: string; value: number; icon: IconName; tone?: StatTone; hint?: string; onPress?: () => void }) {
  const c = statTone[tone];
  return (
    <Card onPress={onPress} accessibilityLabel={onPress ? `${label}: ${value}${hint ? `. ${hint}` : ''}` : undefined}>
      <View style={styles.statRow} accessible={!onPress} accessibilityLabel={onPress ? undefined : `${label}: ${value}`}>
        <View style={[styles.statIcon, { backgroundColor: c.bg }]}>
          <Icon name={icon} size="md" color={c.fg} />
        </View>
        <View style={styles.statText}>
          <Text style={styles.statValue}>{String(value)}</Text>
          <Text style={styles.statLabel}>{label}</Text>
        </View>
      </View>
      {hint ? <Text style={styles.statHint}>{hint}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xl },
  main: { flex: 1, minWidth: 0, gap: spacing.lg },
  aside: { flexShrink: 0, gap: spacing.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, flexWrap: 'wrap' },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1 },
  sectionText: { flexShrink: 1, gap: 2 },
  sectionTitle: { fontSize: t.heading.size, lineHeight: t.heading.line, fontWeight: '700', color: colors.text },
  sectionSubtitle: { fontSize: t.caption.size + 1, lineHeight: t.caption.line + 2, color: colors.textMuted },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  statIcon: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  statText: { flexShrink: 1 },
  statValue: { fontSize: t.title.size, lineHeight: t.title.line, fontWeight: '700', color: colors.text },
  statLabel: { fontSize: t.caption.size + 1, lineHeight: t.caption.line + 2, color: colors.textMuted, fontWeight: '600' },
  statHint: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
});
