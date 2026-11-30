import { StyleSheet, Text, View } from 'react-native';

import { STATUS_LABEL } from '../applyModel';
import type { TimelineStep as Step } from '../statusTimeline';
import { Icon, webMotion } from '@/components';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

export { timelineSteps } from '../statusTimeline';

/** Visual progress timeline (horizontal; wraps on narrow screens). Text + icon for every state, never colour alone. */
export function StatusTimeline({ steps, compact = false }: { steps: Step[]; compact?: boolean }) {
  return (
    <View accessibilityRole="list" accessibilityLabel="Application progress" style={styles.row}>
      {steps.map((s, i) => {
        const final = s.key === 'hired' || s.key === 'rejected';
        const tone = s.state === 'current' ? (s.key === 'rejected' ? 'danger' : s.key === 'hired' ? 'success' : 'accent') : s.state;
        const stateText = s.state === 'current' ? 'current status' : s.state === 'done' ? 'done' : s.state === 'skipped' ? 'skipped' : 'not yet';
        return (
          <View key={s.key} accessibilityRole="text" accessibilityLabel={`${STATUS_LABEL[s.key]}: ${stateText}${s.date ? `, ${s.date}` : ''}`} style={[styles.step, compact && styles.stepCompact]}>
            <View style={styles.dotRow}>
              <View {...(s.state === 'current' ? webMotion({ fhAnim: 'check' }) : {})} style={[styles.dot, dotStyle[tone]]}>
                {s.state === 'done' || (s.state === 'current' && s.key === 'hired') ? <Icon name="check" size={12} color={colors.onAccent} /> : null}
                {s.state === 'current' && s.key === 'rejected' ? <Icon name="close" size={12} color={colors.onAccent} /> : null}
              </View>
              {i < steps.length - 1 ? <View style={[styles.line, (s.state === 'done' || s.state === 'skipped') && styles.lineOn]} /> : null}
            </View>
            <Text style={[styles.label, s.state === 'current' && styles.labelOn, s.state === 'upcoming' && styles.labelMuted]} numberOfLines={1}>
              {final && s.state === 'upcoming' ? 'Decision' : STATUS_LABEL[s.key]}
            </Text>
            {!compact ? <Text style={styles.date}>{s.state === 'skipped' ? 'Skipped' : s.date ? s.date : s.state === 'upcoming' ? 'Not yet' : ' '}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

const dotStyle = StyleSheet.create({
  done: { backgroundColor: colors.accent, borderColor: colors.accent },
  accent: { backgroundColor: colors.surface, borderColor: colors.accent, borderWidth: 3 },
  success: { backgroundColor: colors.success, borderColor: colors.success },
  danger: { backgroundColor: colors.danger, borderColor: colors.danger },
  skipped: { backgroundColor: colors.surfaceMuted, borderColor: colors.borderStrong, borderStyle: 'dashed' },
  upcoming: { backgroundColor: colors.surface, borderColor: colors.border },
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.sm },
  step: { flexGrow: 1, flexBasis: 0, minWidth: 84, gap: 4 },
  stepCompact: { minWidth: 64 },
  dotRow: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 22, height: 22, borderRadius: radius.pill, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  line: { flex: 1, height: 2, marginHorizontal: 4, backgroundColor: colors.border },
  lineOn: { backgroundColor: colors.accent },
  label: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.text },
  labelOn: { color: colors.accentOnTint, fontWeight: '800' },
  labelMuted: { color: colors.textMuted, fontWeight: '500' },
  date: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
});
