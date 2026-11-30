import { StyleSheet, Text, View } from 'react-native';

import { webMotion } from './Motion';
import { colors, radius, type as t } from '@/theme/tokens';

/** Initials in a neutral circle. No photos are loaded, so a missing or slow image can never break a layout. */
/** Initials avatar. `square` = an organisation (rounded tile, deep violet), circle = a person. Never a photo or a logo we do not have. */
export function Avatar({ name, size = 40, square = false }: { name: string; size?: number; square?: boolean }) {
  const initials = name
    .replace(/\(.*?\)/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.avatar, square && styles.avatarOrg, { width: size, height: size, borderRadius: square ? Math.round(size * 0.28) : size / 2 }]}>
      <Text style={[styles.initials, square && styles.initialsOrg, { fontSize: Math.round(size * 0.38) }]}>{initials || '?'}</Text>
    </View>
  );
}

export function Divider() {
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.divider} />;
}

/**
 * Progress that is always computed from real counts (done / total) and always accompanied by a text label, so it never
 * invents a percentage and never relies on colour alone. Renders nothing when there is nothing to measure.
 */
export function ProgressBar({ done, total, label }: { done: number; total: number; label: string }) {
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0) return null;
  const ratio = Math.min(1, Math.max(0, done / total));
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: total, now: Math.min(done, total) }} style={styles.progressWrap}>
      <View style={styles.track}>
        <View {...webMotion({ fhProgress: '1' })} style={[styles.fill, { width: `${ratio * 100}%` }]} />
      </View>
      <Text style={styles.progressLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { backgroundColor: colors.accentTint, alignItems: 'center', justifyContent: 'center' },
  initials: { color: colors.accentOnTint, fontWeight: '700' },
  avatarOrg: { backgroundColor: colors.inkSoft },
  initialsOrg: { color: colors.onInk, fontWeight: '800' },
  divider: { height: 1, backgroundColor: colors.border, alignSelf: 'stretch' },
  progressWrap: { gap: 6 },
  track: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  fill: { height: 8, borderRadius: radius.pill, backgroundColor: colors.accent },
  progressLabel: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
});
