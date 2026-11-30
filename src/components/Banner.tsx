import { StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from './Icon';
import { webMotion } from './Motion';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

type Tone = 'info' | 'success' | 'warning' | 'error';

const toneStyle: Record<Tone, { fg: string; bg: string; glyph: IconName }> = {
  info: { fg: colors.info, bg: colors.infoTint, glyph: 'info' },
  success: { fg: colors.success, bg: colors.successTint, glyph: 'success' },
  warning: { fg: colors.warning, bg: colors.warningTint, glyph: 'warning' },
  error: { fg: colors.danger, bg: colors.dangerTint, glyph: 'error' },
};

/**
 * Inline message (form-level error, confirmation). Always text + glyph (icon) on a tinted panel; errors are announced
 * to screen readers, other tones politely. An optional bold `title` leads longer messages.
 */
export function Banner({ tone = 'info', title, children }: { tone?: Tone; title?: string; children: string }) {
  const c = toneStyle[tone];
  return (
    <View {...webMotion({ fhAnim: 'fade' })} accessibilityRole={tone === 'error' ? 'alert' : undefined} accessibilityLiveRegion={tone === 'error' ? undefined : 'polite'} style={[styles.box, { backgroundColor: c.bg, borderLeftColor: c.fg }]}>
      <View style={styles.icon}>
        <Icon name={c.glyph} size={18} color={c.fg} />
      </View>
      <View style={styles.body}>
        {title ? <Text style={[styles.title, { color: c.fg }]}>{title}</Text> : null}
        <Text style={styles.text}>{children}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', gap: spacing.sm + 2, padding: spacing.md, borderLeftWidth: 4, borderRadius: radius.sm },
  icon: { paddingTop: 3 },
  body: { flex: 1, gap: 2 },
  title: { fontSize: t.label.size + 1, lineHeight: t.label.line + 2, fontWeight: '700' },
  text: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.text },
});
