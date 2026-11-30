import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { colors, radius, spacing, touchTarget, type as t } from '@/theme/tokens';

type Props = Pick<
  TextInputProps,
  | 'value'
  | 'onChangeText'
  | 'placeholder'
  | 'keyboardType'
  | 'autoCapitalize'
  | 'editable'
  | 'autoComplete'
  | 'textContentType'
  | 'returnKeyType'
  | 'onSubmitEditing'
  | 'maxLength'
  | 'autoCorrect'
  | 'multiline'
  | 'numberOfLines'
> & {
  label: string;
  error?: string;
  helper?: string;
  required?: boolean;
  /** Mask the value (passwords). */
  secure?: boolean;
};

/** Labelled input with an inline error linked via accessibility props. Focus is shown by a thicker accent border (web adds the global ring). */
export function TextField({ label, error, helper, required, secure, ...input }: Props) {
  const [focused, setFocused] = useState(false);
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
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.input, input.multiline ? styles.multiline : null, input.editable === false ? styles.readOnly : null, focused ? styles.focused : null, error ? styles.inputError : null]}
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
  wrap: { gap: spacing.xs + 2 },
  label: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.text },
  input: {
    minHeight: touchTarget + 4,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    fontSize: t.body.size,
    color: colors.text,
  },
  multiline: { minHeight: touchTarget * 2.5, paddingVertical: spacing.sm + 2, textAlignVertical: 'top' },
  readOnly: { backgroundColor: colors.surfaceMuted },
  focused: { borderColor: colors.accent, borderWidth: 2, paddingHorizontal: spacing.md - 1 },
  inputError: { borderColor: colors.danger, borderWidth: 2, paddingHorizontal: spacing.md - 1 },
  error: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.danger },
  helper: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
});
