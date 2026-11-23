import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, contentMaxWidth, fontSize, spacing } from '@/theme/tokens';

type Props = {
  title: string;
  subtitle?: string;
  /** Scroll the content (default true). */
  scroll?: boolean;
  /** Optional actions rendered beside the title. */
  actions?: ReactNode;
  children?: ReactNode;
};

/** Page container: title, readable max width on desktop, scrolling content. */
export function Screen({ title, subtitle, scroll = true, actions, children }: Props) {
  const body = (
    <View style={styles.inner}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {actions}
      </View>
      {children}
    </View>
  );

  if (!scroll) return <View style={styles.root}>{body}</View>;
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.scrollContent}>
      {body}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  scrollContent: { flexGrow: 1 },
  inner: {
    width: '100%',
    maxWidth: contentMaxWidth,
    alignSelf: 'center',
    padding: spacing.lg,
    gap: spacing.lg,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  headerText: { flexShrink: 1, gap: spacing.xs },
  title: { fontSize: fontSize.title, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: fontSize.body, color: colors.textMuted },
});
