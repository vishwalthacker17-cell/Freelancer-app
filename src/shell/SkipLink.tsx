import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';

import { colors, radius, spacing, type as t } from '@/theme/tokens';

export const MAIN_CONTENT_ID = 'main-content';

/**
 * Web only: the first Tab stop on every signed-in page. It stays off screen until it receives keyboard focus, then
 * moves focus to the main content so keyboard users can skip the navigation (WCAG 2.4.1). It is exposed as a button
 * because React Native Web only activates button-role pressables with Enter and Space; a div with role "link" ignored Enter.
 */
export function SkipLink() {
  const [focused, setFocused] = useState(false);
  if (Platform.OS !== 'web') return null;
  const skip = () => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(MAIN_CONTENT_ID);
    if (!el) return;
    el.setAttribute('tabindex', '-1');
    el.focus();
  };
  return (
    <Pressable accessibilityRole="button" onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onPress={skip} style={[styles.base, focused ? styles.shown : styles.hidden]}>
      <Text style={styles.text}>Skip to main content</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { position: 'absolute', zIndex: 10, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.accent },
  hidden: { left: -10000, top: 0 },
  shown: { left: spacing.sm, top: spacing.sm },
  text: { fontSize: t.bodyStrong.size, lineHeight: t.bodyStrong.line, fontWeight: '600', color: colors.accentOnTint },
});
