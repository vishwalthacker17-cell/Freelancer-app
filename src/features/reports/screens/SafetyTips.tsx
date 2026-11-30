import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SAFETY_NOTE, SAFETY_TIPS } from '../reportModel';
import { Button } from '@/components';
import { colors, fontSize, lineHeight, radius, spacing } from '@/theme/tokens';

/**
 * Short, practical reminders about common marketplace risk patterns. General guidance only: it never says a particular job or
 * person is fraudulent. `compact` starts collapsed (used inside forms and detail pages).
 */
export function SafetyTips({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(!compact);
  return (
    <View style={styles.box} accessibilityLabel="Safety reminders">
      <Text accessibilityRole="header" style={styles.title}>Staying safe</Text>
      {open ? (
        <>
          {SAFETY_TIPS.map((t) => (
            <View key={t.title} style={styles.tip}>
              <Text style={styles.tipTitle}>{t.title}</Text>
              <Text style={styles.text}>{t.text}</Text>
            </View>
          ))}
          <Text style={styles.small}>{SAFETY_NOTE}</Text>
        </>
      ) : null}
      {compact ? <Button label={open ? 'Hide safety reminders' : 'Show safety reminders'} variant="secondary" onPress={() => setOpen((v) => !v)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface },
  title: { fontSize: fontSize.body, lineHeight: lineHeight.body, fontWeight: '700', color: colors.text },
  tip: { gap: spacing.xs },
  tipTitle: { fontSize: fontSize.body, lineHeight: lineHeight.body, fontWeight: '600', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
