import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing, touchTarget, type as t } from '@/theme/tokens';

/** "Step 2 of 6: Experience" plus a segmented bar. Progress is text + shape, not colour alone. */
export function StepProgress({ steps, current }: { steps: string[]; current: number }) {
  return (
    <View accessible accessibilityLabel={`Step ${current + 1} of ${steps.length}: ${steps[current]}`} style={styles.wrap}>
      <Text style={styles.caption}>
        Step {current + 1} of {steps.length}: {steps[current]}
      </Text>
      <View style={styles.bar}>
        {steps.map((s, i) => (
          <View key={s} style={[styles.segment, i < current && styles.done, i === current && styles.active]} />
        ))}
      </View>
    </View>
  );
}

type ChipProps<T extends string | number> = {
  label: string;
  options: { value: T; label: string; hint?: string }[];
  selected: T[];
  onToggle: (value: T) => void;
  error?: string;
};

/** Multi-select chips (checkbox semantics). Selected = tint + thicker accent border + a check mark, not colour alone. */
export function ChipSelect<T extends string | number>({ label, options, selected, onToggle, error }: ChipProps<T>) {
  return (
    <View style={styles.chipWrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.chips} accessibilityRole="list">
        {options.map((o) => {
          const on = selected.includes(o.value);
          return (
            <Pressable
              key={String(o.value)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              accessibilityLabel={o.label}
              onPress={() => onToggle(o.value)}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>
                {on ? '✓ ' : ''}
                {o.label}
                {o.hint ? ` (${o.hint})` : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function Checkbox({ label, checked, onChange, error }: { label: string; checked: boolean; onChange: (v: boolean) => void; error?: string }) {
  return (
    <View style={styles.cbWrap}>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} aria-checked={checked} accessibilityLabel={label} onPress={() => onChange(!checked)} style={styles.cbRow}>
        <View style={[styles.cbBox, checked && styles.cbBoxOn]}>{checked ? <Text style={styles.cbMark}>✓</Text> : null}</View>
        <Text style={styles.cbLabel}>{label}</Text>
      </Pressable>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** A labelled value that cannot be edited here (e.g. the account e-mail). */
export function ReadOnlyField({ label, value, helper }: { label: string; value: string; helper?: string }) {
  return (
    <View style={styles.ro}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.roValue}>{value}</Text>
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  caption: { fontSize: t.caption.size, lineHeight: t.caption.line, fontWeight: '700', color: colors.textMuted },
  bar: { flexDirection: 'row', gap: spacing.xs },
  segment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.border },
  done: { backgroundColor: colors.accent },
  active: { backgroundColor: colors.accent, opacity: 0.5 },
  label: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.text },
  chipWrap: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { minHeight: touchTarget, paddingHorizontal: spacing.md + 2, justifyContent: 'center', borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.pill, backgroundColor: colors.surface },
  chipOn: { borderColor: colors.accent, borderWidth: 2, paddingHorizontal: spacing.md + 1, backgroundColor: colors.accentTint },
  chipText: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.text },
  chipTextOn: { color: colors.accentOnTint, fontWeight: '700' },
  error: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.danger },
  cbWrap: { gap: spacing.xs },
  cbRow: { flexDirection: 'row', gap: spacing.md, minHeight: touchTarget, alignItems: 'center' },
  cbBox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.borderStrong, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  cbBoxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  cbMark: { color: colors.onAccent, fontSize: 14, lineHeight: 16, fontWeight: '700' },
  cbLabel: { flex: 1, fontSize: t.body.size, lineHeight: t.body.line, color: colors.text },
  ro: { gap: spacing.xs },
  roValue: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.text, paddingVertical: spacing.xs },
  helper: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
});
