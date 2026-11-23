import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { NavigationBar } from './NavigationBar';
import { workroomNav } from './navConfig';
import { useBreakpoint } from './useBreakpoint';
import { colors } from '@/theme/tokens';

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
  subSidebar: { width: 200, backgroundColor: colors.surface, borderRightWidth: 1, borderRightColor: colors.border },
  topTabs: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
});
