import { Link, usePathname } from 'expo-router';
import { Fragment, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { isActive, type NavItem } from './navConfig';
import { Icon } from '@/components/Icon';
import { webMotion } from '@/components/Motion';
import { colors, radius, shadow, spacing, touchTarget, type as t } from '@/theme/tokens';

export type NavVariant = 'sidebar' | 'rail' | 'bottom' | 'top' | 'header';

type Props = {
  items: NavItem[];
  variant: NavVariant;
  accessibilityLabel: string;
  /** Sidebar only: print each item's `group` as a small heading when the group changes. */
  showGroups?: boolean;
  /** 'ink' = the dark-indigo app sidebar/rail; 'light' = on a white surface (workroom sub-navigation). */
  tone?: 'ink' | 'light';
};

/**
 * One navigation list rendered four ways: desktop sidebar (icons, group headings), tablet rail (icon over a short
 * label), phone bottom bar (icon over label) or horizontally scrollable top tabs (workroom on small screens). Every item
 * is a real link: keyboard focusable, works with browser back/forward and refresh on web. The active item has a tinted
 * background, an accent indicator bar, an accent icon AND bold accent text, so it never relies on colour alone.
 */
export function NavigationBar({ items, variant, accessibilityLabel, showGroups = false, tone = 'light' }: Props) {
  const ink = tone === 'ink';
  const pathname = usePathname();

  const links = items.map((item, i) => {
    const active = isActive(item, pathname);
    const heading = showGroups && variant === 'sidebar' && item.group && item.group !== items[i - 1]?.group ? item.group : null;
    return (
      <Fragment key={item.key}>
        {heading ? (
          <Text accessibilityRole="header" style={[styles.group, ink && styles.groupInk, i > 0 && styles.groupSpaced]}>
            {heading}
          </Text>
        ) : null}
        <NavLink item={item} active={active} variant={variant} ink={ink && (variant === 'sidebar' || variant === 'rail')} />
      </Fragment>
    );
  });

  if (variant === 'top' || variant === 'header') {
    return (
      <View role="navigation" aria-label={accessibilityLabel} style={variant === 'header' ? styles.headerWrap : undefined}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.topRow, variant === 'header' && styles.headerRow]}>
          {links}
        </ScrollView>
      </View>
    );
  }

  return (
    <View role="navigation" aria-label={accessibilityLabel} style={containerStyles[variant]}>
      {links}
    </View>
  );
}

function NavLink({ item, active, variant, ink }: { item: NavItem; active: boolean; variant: NavVariant; ink: boolean }) {
  const [hovered, setHovered] = useState(false);
  const fg = ink ? (active || hovered ? colors.onInk : colors.onInkMuted) : active ? colors.accentOnTint : hovered ? colors.text : colors.textMuted;
  const iconColor = ink ? fg : active ? colors.accent : fg;
  const stacked = variant === 'rail' || variant === 'bottom';
  const showIcon = !!item.icon && variant !== 'top';
  return (
    <Link href={item.href} asChild>
      <Pressable
        {...webMotion({ fhNav: '1' })}
        accessibilityRole="link"
        accessibilityLabel={item.label}
        accessibilityState={{ selected: active }}
        aria-current={active ? 'page' : undefined}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        // Link's asChild Slot accepts neither a style function nor an array, so pass one flattened style object.
        style={StyleSheet.flatten([styles.item, itemStyles[variant], hovered && !active ? (ink ? styles.inkHover : itemHoverStyles[variant]) : null, active ? (ink ? styles.inkActive : itemActiveStyles[variant]) : null])}
      >
        {variant === 'sidebar' ? <View {...webMotion({ fhIndicator: active ? 'on' : 'off' })} style={[styles.indicator, active && styles.indicatorOn, active && ink && styles.indicatorInk]} /> : null}
        {showIcon ? <Icon name={item.icon!} size={stacked ? 'md' : 18} color={iconColor} /> : null}
        <Text numberOfLines={1} style={[styles.label, variant === 'rail' && styles.labelSmall, variant === 'bottom' && styles.labelBottom, { color: fg }, active && styles.labelActive]}>
          {variant === 'rail' && item.shortLabel ? item.shortLabel : item.label}
        </Text>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  item: { minHeight: touchTarget, justifyContent: 'center' },
  label: { fontSize: t.label.size + 1, lineHeight: t.label.line, fontWeight: '500', flexShrink: 1 },
  labelSmall: { fontSize: t.overline.size, lineHeight: t.overline.line, textAlign: 'center' },
  labelBottom: { fontSize: t.overline.size, lineHeight: t.overline.line, textAlign: 'center' },
  labelActive: { fontWeight: '700' },
  group: { fontSize: t.overline.size, lineHeight: t.overline.line, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.8, paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  groupInk: { color: colors.onInkMuted, opacity: 0.85 },
  groupSpaced: { marginTop: spacing.lg },
  inkHover: { backgroundColor: colors.inkSoft },
  inkActive: { backgroundColor: colors.accent, ...shadow.glow },
  indicatorInk: { backgroundColor: colors.gold, left: -spacing.md + 2, width: 4 },
  indicator: { position: 'absolute', left: 0, top: 10, bottom: 10, width: 3, borderRadius: 2, backgroundColor: 'transparent' },
  indicatorOn: { backgroundColor: colors.accent },
  topRow: { gap: spacing.xs, paddingHorizontal: spacing.md },
  headerRow: { alignItems: 'center', paddingHorizontal: 0 },
  headerWrap: { flex: 1, minWidth: 0 },
});

const containerStyles = StyleSheet.create({
  sidebar: { gap: 2, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  rail: { gap: spacing.xs, padding: spacing.sm },
  bottom: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  top: {},
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 1, flexWrap: 'wrap' },
});

const itemStyles = StyleSheet.create({
  sidebar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: spacing.md, paddingHorizontal: spacing.md, borderRadius: radius.sm, minHeight: 40 },
  rail: { paddingHorizontal: spacing.xs, paddingVertical: spacing.sm, borderRadius: radius.md, alignItems: 'center', gap: 4 },
  bottom: { flex: 1, alignItems: 'center', gap: 2, paddingTop: 6, paddingBottom: 4, borderTopWidth: 2, borderTopColor: 'transparent' },
  top: { paddingHorizontal: spacing.md, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, minHeight: 40, borderRadius: radius.pill },
});

const itemHoverStyles = StyleSheet.create({
  sidebar: { backgroundColor: colors.surfaceMuted },
  rail: { backgroundColor: colors.surfaceMuted },
  bottom: {},
  top: { borderBottomColor: colors.border },
  header: { backgroundColor: colors.surfaceMuted },
});

const itemActiveStyles = StyleSheet.create({
  sidebar: { backgroundColor: colors.accentTint },
  rail: { backgroundColor: colors.accentTint },
  bottom: { borderTopColor: colors.accent },
  top: { borderBottomColor: colors.accent },
  header: { backgroundColor: colors.accentTint },
});
