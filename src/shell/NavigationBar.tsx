import { Link, usePathname } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { isActive, type NavItem } from './navConfig';
import { colors, fontSize, radius, spacing, touchTarget } from '@/theme/tokens';

export type NavVariant = 'sidebar' | 'rail' | 'bottom' | 'top';

type Props = {
  items: NavItem[];
  variant: NavVariant;
  accessibilityLabel: string;
};

/**
 * One navigation list rendered four ways: desktop sidebar, tablet rail, phone
 * bottom tabs, or horizontally scrollable top tabs (workroom on small screens).
 * Every item is a real link: keyboard focusable, works with browser back/forward
 * and refresh on web. Active state is text + underline/bar, not colour alone.
 */
export function NavigationBar({ items, variant, accessibilityLabel }: Props) {
  const pathname = usePathname();

  const links = items.map((item) => {
    const active = isActive(item, pathname);
    return (
      <Link key={item.key} href={item.href} asChild>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={item.label}
          accessibilityState={{ selected: active }}
          aria-current={active ? 'page' : undefined}
          // Link's asChild Slot accepts neither a style function nor an array,
          // so pass one flattened style object.
          style={StyleSheet.flatten([
            styles.item,
            itemStyles[variant],
            active ? itemActiveStyles[variant] : null,
          ])}
        >
          <Text style={[styles.label, variant === 'rail' && styles.labelSmall, active && styles.labelActive]}>
            {item.label}
          </Text>
        </Pressable>
      </Link>
    );
  });

  if (variant === 'top') {
    return (
      <View accessibilityRole="tablist" accessibilityLabel={accessibilityLabel}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.topRow}>
          {links}
        </ScrollView>
      </View>
    );
  }

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={containerStyles[variant]}
    >
      {links}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { minHeight: touchTarget, justifyContent: 'center' },
  label: { fontSize: fontSize.body, color: colors.textMuted, fontWeight: '500' },
  labelSmall: { fontSize: fontSize.caption, textAlign: 'center' },
  labelActive: { color: colors.accent, fontWeight: '700' },
  topRow: { gap: spacing.xs, paddingHorizontal: spacing.lg },
});

const containerStyles = StyleSheet.create({
  sidebar: { gap: spacing.xs, padding: spacing.md },
  rail: { gap: spacing.xs, padding: spacing.sm },
  bottom: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  top: {},
});

const itemStyles = StyleSheet.create({
  sidebar: { paddingHorizontal: spacing.md, borderRadius: radius.sm, borderLeftWidth: 3, borderLeftColor: 'transparent' },
  rail: { paddingHorizontal: spacing.xs, borderRadius: radius.sm, alignItems: 'center', borderLeftWidth: 3, borderLeftColor: 'transparent' },
  bottom: { flex: 1, alignItems: 'center', borderTopWidth: 3, borderTopColor: 'transparent' },
  top: { paddingHorizontal: spacing.md, borderBottomWidth: 3, borderBottomColor: 'transparent' },
});

const itemActiveStyles = StyleSheet.create({
  sidebar: { backgroundColor: colors.accentTint, borderLeftColor: colors.accent },
  rail: { backgroundColor: colors.accentTint, borderLeftColor: colors.accent },
  bottom: { borderTopColor: colors.accent },
  top: { borderBottomColor: colors.accent },
});
