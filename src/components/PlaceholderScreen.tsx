import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Card } from './Card';
import { Screen } from './Screen';
import { colors, fontSize, lineHeight } from '@/theme/tokens';

/**
 * Temporary body for routes that are not built yet. Makes it obvious that the
 * screen is a placeholder so it can never be mistaken for a working feature.
 */
export function PlaceholderScreen({
  title,
  planned,
  children,
}: {
  title: string;
  /** What this screen will do, in a sentence (from docs/IMPLEMENTATION_MAP.md). */
  planned: string;
  children?: ReactNode;
}) {
  return (
    <Screen title={title} subtitle="Placeholder: not built yet">
      <Card>
        <Text style={styles.text}>{planned}</Text>
      </Card>
      {children}
    </Screen>
  );
}

const styles = StyleSheet.create({ text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text } });
