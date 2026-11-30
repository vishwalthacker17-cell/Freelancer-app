import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { webMotion } from './Motion';
import type { AppErrorKind } from '@/lib/errors';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

const errorCopy: Record<AppErrorKind, { title: string; body: string }> = {
  network: { title: 'Connection problem', body: 'Check your connection and try again.' },
  permission_denied: { title: 'Access denied', body: 'You do not have access to this.' },
  not_found: { title: 'Not found', body: 'We could not find what you were looking for.' },
  conflict: { title: 'Please refresh', body: 'That action conflicts with the current state. Refresh and try again.' },
  validation: { title: 'Check your information', body: 'Some of the information is not valid.' },
  auth: { title: 'Please log in again', body: 'Your session has expired or is no longer valid.' },
  rate_limited: { title: 'Too many attempts', body: 'Please wait a few minutes and try again.' },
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

/**
 * One sentence explaining what is missing plus at most one primary action. An optional title gives it a heading and an
 * optional icon (decorative) gives the empty area a calm focal point.
 */
export function EmptyState({ message, title, actionLabel, onAction, icon }: { message: string; title?: string; actionLabel?: string; onAction?: () => void; icon?: IconName }) {
  return (
    <View style={styles.center}>
      {icon ? (
        <View style={styles.emptyMark}>
          <Icon name={icon} size="lg" color={colors.accentOnTint} />
        </View>
      ) : null}
      {title ? <Text accessibilityRole="header" style={styles.title}>{title}</Text> : null}
      <Text style={styles.body}>{message}</Text>
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} /> : null}
    </View>
  );
}

export function ErrorState({ kind = 'unknown', onRetry }: { kind?: AppErrorKind; onRetry?: () => void }) {
  const copy = errorCopy[kind];
  return (
    <View accessibilityRole="alert" style={styles.center}>
      <View style={styles.mark}>
        <Icon name="error" size="lg" color={colors.danger} />
      </View>
      <Text style={styles.title}>{copy.title}</Text>
      <Text style={styles.body}>{copy.body}</Text>
      {onRetry ? <Button label="Try again" variant="secondary" onPress={onRetry} /> : null}
    </View>
  );
}

/**
 * A placeholder bar for content that is loading, with a soft shimmer on web (CSS; stopped entirely by
 * prefers-reduced-motion). It never flashes and is decorative (hidden from assistive technology).
 */
export function Skeleton({ width = '100%', height = 14 }: { width?: number | `${number}%`; height?: number }) {
  return <View {...webMotion({ fhShimmer: '1' })} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width, height, borderRadius: height / 2, backgroundColor: colors.surfaceMuted }} />;
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  title: { fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text, textAlign: 'center' },
  body: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.textMuted, textAlign: 'center', maxWidth: 420 },
  mark: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.dangerTint, alignItems: 'center', justifyContent: 'center' },
  emptyMark: { width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.accentTint, alignItems: 'center', justifyContent: 'center' },
});
