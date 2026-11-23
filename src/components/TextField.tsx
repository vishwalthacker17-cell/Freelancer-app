import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { colors, fontSize, radius, spacing, touchTarget } from '@/theme/tokens';

type Props = Pick<
  TextInputProps,
  'value' | 'onChangeText' | 'placeholder' | 'keyboardType' | 'autoCapitalize' | 'editable'
> & {
  label: string;
  error?: string;
  helper?: string;
  required?: boolean;
  /** Mask the value (passwords). */
  secure?: boolean;
};

/** Labelled input with an inline error linked via accessibility props. */
export function TextField({ label, error, helper, required, secure, ...input }: Props) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>
        {label}
        {required ? ' *' : ''}
      </Text>
      <TextInput
        {...input}
        secureTextEntry={secure}
        accessibilityLabel={label}
        aria-invalid={error ? true : undefined}
        style={[styles.input, error ? styles.inputError : null]}
        placeholderTextColor={colors.textMuted}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : helper ? (
        <Text style={styles.helper}>{helper}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  label: { fontSize: fontSize.caption, fontWeight: '600', color: colors.text },
  input: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    fontSize: fontSize.body,
    color: colors.text,
  },
  inputError: { borderColor: colors.danger },
  error: { fontSize: fontSize.caption, color: colors.danger },
  helper: { fontSize: fontSize.caption, color: colors.textMuted },
});
