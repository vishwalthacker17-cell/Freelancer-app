import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing, touchTarget, type as t } from '@/theme/tokens';

type Option<T extends string> = { value: T; label: string; description?: string };

type Props<T extends string> = {
  label: string;
  options: Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
  error?: string;
};

/** Single-choice group (radio semantics). Selection is a filled ring, a thicker accent border and a tint: never colour alone. */
export function ChoiceGroup<T extends string>({ label, options, value, onChange, error }: Props<T>) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            aria-checked={selected}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            style={[styles.option, selected && styles.optionSelected]}
          >
            <View style={[styles.ring, selected && styles.ringOn]}>{selected ? <View style={styles.dot} /> : null}</View>
            <View style={styles.optionText}>
              <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>{o.label}</Text>
              {o.description ? <Text style={styles.description}>{o.description}</Text> : null}
            </View>
          </Pressable>
        );
      })}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  label: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.text },
  option: { minHeight: touchTarget + 4, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, backgroundColor: colors.surface },
  optionSelected: { borderColor: colors.accent, borderWidth: 2, padding: spacing.md - 1, backgroundColor: colors.accentTint },
  ring: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  ringOn: { borderColor: colors.accent },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  optionText: { flex: 1, gap: 2 },
  optionLabel: { fontSize: t.body.size, lineHeight: t.body.line, fontWeight: '600', color: colors.text },
  optionLabelSelected: { color: colors.accentOnTint },
  description: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
  error: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.danger },
});
