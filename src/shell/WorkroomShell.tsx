import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { NavigationBar } from './NavigationBar';
import { workroomNav } from './navConfig';
import { useBreakpoint } from './useBreakpoint';
import { colors, shell, spacing, type as t } from '@/theme/tokens';

/**
 * Workroom sub-navigation: Overview / Tasks / Milestones / Files / Deliverables /
 * Discussion / Activity. Left column on desktop, scrollable top tabs otherwise.
 * Rendered inside the role shell, so the main navigation stays available.
 */
export function WorkroomShell({ projectId, children }: { projectId: string; children: ReactNode }) {
  const breakpoint = useBreakpoint();
  const items = workroomNav(projectId);

  if (breakpoint === 'desktop') {
    return (
      <View style={styles.row}>
        <View style={styles.subSidebar}>
          <Text style={styles.subHead}>Project</Text>
          <NavigationBar items={items} variant="sidebar" accessibilityLabel="Project navigation" />
        </View>
        <View style={styles.flex}>{children}</View>
      </View>
    );
  }

  return (
    <View style={styles.flex}>
      <View style={styles.topTabs}>
        <NavigationBar items={items} variant="top" accessibilityLabel="Project navigation" />
      </View>
      <View style={styles.flex}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flex: 1, flexDirection: 'row' },
  subSidebar: { width: shell.subSidebar, backgroundColor: colors.surface, borderRightWidth: 1, borderRightColor: colors.border, paddingTop: spacing.lg },
  subHead: { fontSize: t.overline.size, lineHeight: t.overline.line, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.8, paddingHorizontal: spacing.lg + spacing.md, paddingBottom: spacing.xs },
  topTabs: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
});
