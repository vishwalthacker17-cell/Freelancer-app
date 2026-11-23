import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from './Button';
import { colors, fontSize, spacing } from '@/theme/tokens';

/** Short, safe error kinds. Never render raw SQL, stack traces or provider text. */
export type AppErrorKind = 'network' | 'permission_denied' | 'not_found' | 'unknown';

const errorCopy: Record<AppErrorKind, { title: string; body: string }> = {
  network: { title: 'Connection problem', body: 'Check your connection and try again.' },
  permission_denied: { title: 'Access denied', body: 'You do not have access to this.' },
  not_found: { title: 'Not found', body: 'We could not find what you were looking for.' },
  unknown: { title: 'Something went wrong', body: 'Please try again.' },
};

export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} style={styles.center}>
      <ActivityIndicator color={colors.accent} />
      <Text style={styles.body}>{label}…</Text>
    </View>
  );
}

/** One sentence explaining what is missing plus at most one primary action. */
export function EmptyState({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.center}>
      <Text style={styles.body}>{message}</Text>
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} /> : null}
    </View>
  );
}

export function ErrorState({
  kind = 'unknown',
  onRetry,
}: {
  kind?: AppErrorKind;
  onRetry?: () => void;
}) {
  const copy = errorCopy[kind];
  return (
    <View accessibilityRole="alert" style={styles.center}>
      <Text style={styles.title}>{copy.title}</Text>
      <Text style={styles.body}>{copy.body}</Text>
      {onRetry ? <Button label="Try again" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  title: { fontSize: fontSize.subtitle, fontWeight: '700', color: colors.text, textAlign: 'center' },
  body: { fontSize: fontSize.body, color: colors.textMuted, textAlign: 'center' },
});
