import { useRouter, type Href } from 'expo-router';
import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { Icon } from './Icon';
import { webMotion } from './Motion';
import { colors, spacing, type as t } from '@/theme/tokens';

export type Crumb = { label: string; href?: Href };
type State = PressableStateCallbackType & { hovered?: boolean };

/**
 * Where you are and how you got here: parent sections as links, the current page as plain text (aria-current).
 * Links use the router (browser history keeps working). Long labels truncate; the full text stays the accessible name.
 * `tone="onDark"` is for breadcrumbs placed on a gradient header.
 */
export function Breadcrumbs({ items, tone = 'default' }: { items: Crumb[]; tone?: 'default' | 'onDark' }) {
  const router = useRouter();
  if (items.length < 2) return null;
  const dark = tone === 'onDark';
  return (
    <View {...webMotion({ fhAnim: 'fade' })} role="navigation" aria-label="Breadcrumb" style={styles.row}>
      {items.map((c, i) => {
        const last = i === items.length - 1;
        return (
          <Fragment key={`${c.label}-${i}`}>
            {i > 0 ? <Icon name="chevronRight" size={14} color={dark ? colors.onInkMuted : colors.textMuted} /> : null}
            {last || !c.href ? (
              <Text numberOfLines={1} aria-current={last ? 'page' : undefined} style={[styles.current, dark && styles.currentDark]}>{c.label}</Text>
            ) : (
              <Pressable accessibilityRole="link" accessibilityLabel={c.label} onPress={() => router.navigate(c.href as never)} hitSlop={6} style={(s: State) => [styles.link, s.hovered && styles.linkHover]}>
                <Text numberOfLines={1} style={[styles.linkText, dark && styles.linkTextDark]}>{c.label}</Text>
              </Pressable>
            )}
          </Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs, minWidth: 0 },
  link: { borderRadius: 4, maxWidth: 260 },
  linkHover: { opacity: 0.8 },
  linkText: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.accent, textDecorationLine: 'underline' },
  linkTextDark: { color: colors.onInk },
  current: { flexShrink: 1, maxWidth: 360, fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.textMuted },
  currentDark: { color: colors.onInkMuted },
});
