import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { devPreviewEnabled, fetchDemoSession, isPreviewing, rememberOriginal, takeOriginal, type PreviewRole } from './devPreview';
import { Icon, webMotion } from '@/components';
import { useAccount } from '@/features/auth';
import { getSupabase } from '@/lib/supabase/client';
import { colors, radius, shadow, spacing, type as t } from '@/theme/tokens';

/**
 * DEV PREVIEW floating switcher (development builds only; see devPreview.ts). Switches between the seeded demo
 * freelancer and demo company by signing in as that demo account on the local mock. Desktop: a compact bar at the
 * bottom centre. Phones: a small pill above the bottom navigation that expands on tap, so it never covers navigation.
 */
export function DevPreviewBar() {
  const account = useAccount();
  const insets = useSafeAreaInsets();
  const phone = useWindowDimensions().width < 768;
  const [open, setOpen] = useState(!phone);
  const [busy, setBusy] = useState<PreviewRole | 'exit' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(isPreviewing);
  if (!devPreviewEnabled()) return null;

  const current: PreviewRole | null = account.status === 'signed_in' && (account.role === 'freelancer' || account.role === 'company') ? account.role : null;

  const switchTo = async (role: PreviewRole) => {
    if (busy || role === current) return;
    setBusy(role);
    setError(null);
    try {
      const auth = getSupabase().auth;
      if (!isPreviewing()) {
        const { data } = await auth.getSession();
        rememberOriginal(data.session ? { access_token: data.session.access_token, refresh_token: data.session.refresh_token } : null);
      }
      const s = await fetchDemoSession(role);
      const { error: e } = await auth.setSession(s);
      if (e) throw e;
      setActive(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not switch.');
    } finally {
      setBusy(null);
    }
  };

  const exit = async () => {
    if (busy) return;
    setBusy('exit');
    setError(null);
    try {
      const auth = getSupabase().auth;
      const back = takeOriginal();
      if (back) {
        const { error: e } = await auth.setSession(back);
        if (e) await auth.signOut();
      } else {
        await auth.signOut();
      }
      setActive(false);
    } catch {
      setError('Could not exit the preview.');
    } finally {
      setBusy(null);
    }
  };

  const bottom = phone ? insets.bottom + 72 : spacing.lg;
  const position = Platform.OS === 'web' ? ({ position: 'fixed' } as unknown as object) : { position: 'absolute' as const };

  if (!open) {
    return (
      <View pointerEvents="box-none" style={[styles.anchor, position, { bottom }, phone ? styles.anchorPhone : null]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Open the developer preview switcher" onPress={() => setOpen(true)} style={styles.pill}>
          <Text style={styles.devLabel}>DEV</Text>
          <Text style={styles.pillText}>{current === 'company' ? 'Company' : current === 'freelancer' ? 'Freelancer' : 'Preview'}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View pointerEvents="box-none" style={[styles.anchor, position, { bottom }, phone ? styles.anchorPhone : null]}>
      <View {...webMotion({ fhAnim: 'pop' })} accessibilityRole="toolbar" accessibilityLabel="Developer preview switcher (development only)" style={styles.bar}>
        <View style={styles.tag}>
          <Icon name="settings" size={12} color={colors.ink} />
          <Text style={styles.tagText}>DEV PREVIEW</Text>
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel="Preview as" style={styles.segment}>
          {(['freelancer', 'company'] as const).map((r) => {
            const on = current === r;
            return (
              <Pressable
                key={r}
                {...webMotion({ fhPress: '1' })}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, busy: busy === r }}
                aria-checked={on}
                accessibilityLabel={`Preview as the demo ${r}`}
                onPress={() => switchTo(r)}
                style={[styles.option, on && styles.optionOn]}
              >
                {on ? <Icon name="check" size={12} color={colors.onAccent} /> : null}
                <Text style={[styles.optionText, on && styles.optionTextOn]}>{busy === r ? 'Switching…' : r === 'freelancer' ? 'Freelancer' : 'Company'}</Text>
              </Pressable>
            );
          })}
        </View>
        {active ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Exit preview and return to the previous session" onPress={exit} style={styles.exit}>
            <Icon name="close" size={14} color={colors.onInk} />
            <Text style={styles.exitText}>{busy === 'exit' ? 'Exiting…' : 'Exit Preview'}</Text>
          </Pressable>
        ) : null}
        {phone ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Minimise the developer preview switcher" onPress={() => setOpen(false)} style={styles.min}>
            <Icon name="chevronDown" size={16} color={colors.onInkMuted} />
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.note}>{error ?? 'Seeded demo accounts on the local mock only. Not available in production.'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { left: 0, right: 0, alignItems: 'center', zIndex: 1000, gap: 4 },
  anchorPhone: { alignItems: 'flex-end', paddingHorizontal: spacing.md },
  bar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm, paddingVertical: spacing.xs + 2, paddingHorizontal: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.ink, borderWidth: 1, borderColor: colors.inkSoft, ...shadow.raised, maxWidth: '100%' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.gold },
  tagText: { fontSize: 11, lineHeight: 14, fontWeight: '800', color: colors.ink, letterSpacing: 0.6 },
  segment: { flexDirection: 'row', padding: 3, borderRadius: radius.pill, backgroundColor: colors.inkSoft },
  option: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.md, borderRadius: radius.pill },
  optionOn: { backgroundColor: colors.accent },
  optionText: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.onInkMuted },
  optionTextOn: { color: colors.onAccent, fontWeight: '700' },
  exit: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.onInkMuted },
  exitText: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.onInk },
  min: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  note: { fontSize: 11, lineHeight: 14, color: colors.textMuted, backgroundColor: colors.surface, paddingHorizontal: spacing.sm, borderRadius: radius.sm, overflow: 'hidden' },
  pill: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 4, paddingRight: spacing.md, borderRadius: radius.pill, backgroundColor: colors.ink, ...shadow.raised },
  devLabel: { fontSize: 11, lineHeight: 14, fontWeight: '800', color: colors.ink, backgroundColor: colors.gold, paddingHorizontal: 6, paddingVertical: 4, borderRadius: radius.pill, overflow: 'hidden' },
  pillText: { fontSize: t.caption.size, lineHeight: t.caption.line, fontWeight: '700', color: colors.onInk },
});
