import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { enterDemo, exitDemo } from './demoBackend';
import { DEMO_MODE_ENABLED, pendingNavigation, useDemoRole, type DemoRole } from './demoMode';
import { Icon, webMotion } from '@/components';
import { devPreviewEnabled, fetchDemoSession, isPreviewing, rememberOriginal, takeOriginal } from '@/dev/devPreview';
import { useAccount } from '@/features/auth';
import { getSupabase } from '@/lib/supabase/client';
import { colors, radius, shadow, spacing, type as t } from '@/theme/tokens';

type Busy = DemoRole | 'exit' | null;

/**
 * The one floating preview switcher, in two modes:
 *  - WORKOLA DEMO PREVIEW (EXPO_PUBLIC_WORKOLA_DEMO_MODE=true): public presentation mode on the isolated in-browser
 *    demo (see demoBackend.ts). Works logged out; never contacts the real backend; Exit returns to the landing page.
 *  - DEV PREVIEW (development builds against the local mock, demo flag off): signs in as the seeded demo accounts on
 *    the local mock server (src/dev/devPreview.ts), as before.
 * Desktop: a compact bar at the bottom centre. Phones: a small pill above the bottom navigation that expands on tap.
 * Colours come from the theme tokens, so it follows the selected theme and mode.
 */
export function DemoPreviewPanel() {
  const router = useRouter();
  const account = useAccount();
  const demoRole = useDemoRole();
  const insets = useSafeAreaInsets();
  const phone = useWindowDimensions().width < 768;
  const [open, setOpen] = useState(!phone);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [devActive, setDevActive] = useState(isPreviewing);
  const demo = DEMO_MODE_ENABLED;

  const current: DemoRole | null = demo
    ? demoRole && account.status === 'signed_in' && account.role === demoRole ? demoRole : null
    : account.status === 'signed_in' && (account.role === 'freelancer' || account.role === 'company') ? account.role : null;

  // Open the matching dashboard once the account state reflects the switch (or the landing page after exiting). The
  // pending destination is module state, so it survives the account-state remount that entering or leaving causes.
  useEffect(() => {
    const target = pendingNavigation.get();
    if (!target) return;
    if (target === 'exit') {
      if (account.status !== 'loading') {
        pendingNavigation.set(null);
        router.replace('/welcome' as never);
      }
      return;
    }
    if (account.status === 'signed_in' && account.role === target) {
      pendingNavigation.set(null);
      router.replace(`/${target}/home` as never);
    }
  }, [account, router]);

  if (!demo && !devPreviewEnabled()) return null;
  const active = demo ? demoRole !== null : devActive;

  const switchTo = async (role: DemoRole) => {
    if (busy || role === current) return;
    setBusy(role);
    setError(null);
    try {
      if (demo) {
        await enterDemo(role);
      } else {
        const auth = getSupabase().auth;
        if (!isPreviewing()) {
          const { data } = await auth.getSession();
          rememberOriginal(data.session ? { access_token: data.session.access_token, refresh_token: data.session.refresh_token } : null);
        }
        const { error: e } = await auth.setSession(await fetchDemoSession(role));
        if (e) throw e;
        setDevActive(true);
      }
      pendingNavigation.set(role);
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
      if (demo) {
        await exitDemo();
        pendingNavigation.set('exit');
      } else {
        const auth = getSupabase().auth;
        const back = takeOriginal();
        if (back) {
          const { error: e } = await auth.setSession(back);
          if (e) await auth.signOut();
        } else {
          await auth.signOut();
        }
        setDevActive(false);
      }
    } catch {
      setError('Could not exit the preview.');
    } finally {
      setBusy(null);
    }
  };

  const label = demo ? 'WORKOLA DEMO PREVIEW' : 'DEV PREVIEW';
  const note = error ?? (demo ? 'Sample data only. Changes stay in this tab and reset when you reload.' : 'Seeded demo accounts on the local mock only. Not available in production.');
  const bottom = phone ? insets.bottom + 72 : spacing.lg;
  const position = Platform.OS === 'web' ? ({ position: 'fixed' } as unknown as object) : { position: 'absolute' as const };

  if (!open) {
    return (
      <View pointerEvents="box-none" style={[styles.anchor, position, { bottom }, phone ? styles.anchorPhone : null]}>
        <Pressable accessibilityRole="button" accessibilityLabel={demo ? 'Open the Workola demo preview' : 'Open the developer preview switcher'} onPress={() => setOpen(true)} style={styles.pill}>
          <Text style={styles.devLabel}>{demo ? 'DEMO' : 'DEV'}</Text>
          <Text style={styles.pillText}>{current === 'company' ? 'Company' : current === 'freelancer' ? 'Freelancer' : 'Preview'}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View pointerEvents="box-none" style={[styles.anchor, position, { bottom }, phone ? styles.anchorPhone : null]}>
      <View {...webMotion({ fhAnim: 'pop' })} accessibilityRole="toolbar" accessibilityLabel={demo ? 'Workola demo preview' : 'Developer preview switcher (development only)'} style={[styles.bar, phone && styles.barPhone]}>
        <View style={styles.tag}>
          <Icon name={demo ? 'sparkle' : 'settings'} size={12} color={colors.ink} />
          <Text style={styles.tagText}>{label}</Text>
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
                <Icon name={r === 'freelancer' ? 'account' : 'company'} size={13} color={on ? colors.onAccent : colors.onInkMuted} />
                <Text style={[styles.optionText, on && styles.optionTextOn]}>{busy === r ? (demo && !active ? 'Preparing demo…' : 'Switching…') : r === 'freelancer' ? 'Freelancer' : 'Company'}</Text>
              </Pressable>
            );
          })}
        </View>
        {active ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={demo ? 'Exit demo mode and return to the landing page' : 'Exit preview and return to the previous session'}
            onPress={exit}
            style={styles.exit}
          >
            <Icon name="close" size={14} color={colors.onInk} />
            <Text style={styles.exitText}>{busy === 'exit' ? 'Exiting…' : demo ? 'Exit Demo' : 'Exit Preview'}</Text>
          </Pressable>
        ) : null}
        {phone ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Minimise the preview switcher" onPress={() => setOpen(false)} style={styles.min}>
            <Icon name="chevronDown" size={16} color={colors.onInkMuted} />
          </Pressable>
        ) : null}
      </View>
      <Text accessibilityLiveRegion="polite" style={[styles.note, error && styles.noteError]}>{note}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { left: 0, right: 0, alignItems: 'center', zIndex: 1000, gap: 4 },
  anchorPhone: { alignItems: 'flex-end', paddingHorizontal: spacing.md },
  bar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.xs + 2, paddingHorizontal: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.ink, borderWidth: 1, borderColor: colors.inkSoft, ...shadow.raised, maxWidth: '100%' },
  barPhone: { borderRadius: radius.xl, padding: spacing.sm },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.gold },
  tagText: { fontSize: 11, lineHeight: 14, fontWeight: '800', color: colors.ink, letterSpacing: 0.6 },
  segment: { flexDirection: 'row', padding: 3, borderRadius: radius.pill, backgroundColor: colors.inkSoft },
  option: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, borderRadius: radius.pill },
  optionOn: { backgroundColor: colors.accent },
  optionText: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.onInkMuted },
  optionTextOn: { color: colors.onAccent, fontWeight: '700' },
  exit: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.onInkMuted },
  exitText: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.onInk },
  min: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  note: { fontSize: 11, lineHeight: 14, color: colors.textMuted, backgroundColor: colors.surface, paddingHorizontal: spacing.sm, borderRadius: radius.sm, overflow: 'hidden' },
  noteError: { color: colors.danger },
  pill: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 4, paddingRight: spacing.md, borderRadius: radius.pill, backgroundColor: colors.ink, ...shadow.raised },
  devLabel: { fontSize: 11, lineHeight: 14, fontWeight: '800', color: colors.ink, backgroundColor: colors.gold, paddingHorizontal: 6, paddingVertical: 4, borderRadius: radius.pill, overflow: 'hidden' },
  pillText: { fontSize: t.caption.size, lineHeight: t.caption.line, fontWeight: '700', color: colors.onInk },
});
