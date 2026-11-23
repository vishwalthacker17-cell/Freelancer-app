import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NavigationBar } from './NavigationBar';
import { navFor, roleLabel } from './navConfig';
import { useBreakpoint } from './useBreakpoint';
import { Button } from '@/components';
import { useAccount, type Role } from '@/features/auth';
import { colors, fontSize, spacing } from '@/theme/tokens';

/**
 * Role-aware app chrome around the same route tree:
 *  - phone   : top bar + bottom tabs
 *  - tablet  : top bar + compact left rail
 *  - desktop : persistent left sidebar + top bar
 * Navigation items come from navConfig per role; roles are never mixed.
 */
export function AdaptiveShell({ role, children }: { role: Role; children: ReactNode }) {
  const breakpoint = useBreakpoint();
  const insets = useSafeAreaInsets();
  const { signOut } = useAccount();
  const items = navFor(role);
  const label = `${roleLabel[role]} navigation`;

  const topBar = (
    <View style={[styles.topBar, breakpoint === 'phone' && { paddingTop: insets.top + spacing.sm }]}>
      <Text accessibilityRole="header" style={styles.brand}>
        {breakpoint === 'desktop' ? 'Freelancer Marketplace' : roleLabel[role]}
      </Text>
      <Button label="Sign out" variant="secondary" onPress={signOut} />
    </View>
  );

  if (breakpoint === 'phone') {
    return (
      <View style={styles.root}>
        {topBar}
        <View style={styles.content}>{children}</View>
        <View style={{ paddingBottom: insets.bottom, backgroundColor: colors.surface }}>
          <NavigationBar items={items} variant="bottom" accessibilityLabel={label} />
        </View>
      </View>
    );
  }

  const isDesktop = breakpoint === 'desktop';
  return (
    <View style={styles.rootRow}>
      <View style={[styles.side, isDesktop ? styles.sidebar : styles.rail]}>
        {isDesktop ? <Text style={styles.sideRole}>{roleLabel[role]}</Text> : null}
        <NavigationBar items={items} variant={isDesktop ? 'sidebar' : 'rail'} accessibilityLabel={label} />
      </View>
      <View style={styles.main}>
        {topBar}
        <View style={styles.content}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  rootRow: { flex: 1, flexDirection: 'row', backgroundColor: colors.canvas },
  main: { flex: 1 },
  content: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  brand: { fontSize: fontSize.subtitle, fontWeight: '700', color: colors.text },
  side: { backgroundColor: colors.surface, borderRightWidth: 1, borderRightColor: colors.border },
  sidebar: { width: 240, paddingTop: spacing.lg },
  rail: { width: 96, paddingTop: spacing.lg },
  sideRole: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    fontSize: fontSize.caption,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
});
