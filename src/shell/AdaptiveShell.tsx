import { useRouter, usePathname } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type PressableStateCallbackType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AccountMenu } from './AccountMenu';
import { NavigationBar } from './NavigationBar';
import { MAIN_CONTENT_ID, SkipLink } from './SkipLink';
import { activeItem, navFor, profileHref, roleLabel } from './navConfig';
import { useBreakpoint } from './useBreakpoint';
import { BRAND } from '@/brand/brand';
import { HomeLink } from '@/brand/HomeLink';
import { BeaconMark, WorkolaLogo } from '@/brand/WorkolaLogo';
import { Avatar, Button, Icon, IconButton, webMotion } from '@/components';
import { ThemeStudio } from '@/features/appearance/ThemeStudio';
import { useAppearance } from '@/theme/appearance';
import { useAccount, type Role } from '@/features/auth';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { colors, radius, shadow, shell, spacing, type as t } from '@/theme/tokens';

type State = PressableStateCallbackType & { hovered?: boolean };

/** The Workola Beacon symbol alone (collapsed rail, phone header); theme-aware. The link around it carries the name. */
function BrandMark({ size = 32, onDark = false }: { size?: number; onDark?: boolean }) {
  return <BeaconMark size={size} crop="icon" surface={onDark ? 'dark' : 'auto'} />;
}

/** Quiet role label. The role is text, never only a colour, and the same accent is used for both roles. */
function RolePill({ role }: { role: Role }) {
  return (
    <View style={styles.rolePill}>
      <View style={styles.roleDot} />
      <Text style={styles.roleText}>{`${roleLabel[role]} workspace`}</Text>
    </View>
  );
}

/** Sidebar foot: who is signed in (opens their profile) and a quiet Help entry. */
function SidebarAccount({ role }: { role: Role }) {
  const router = useRouter();
  const account = useAccount();
  const name = account.status === 'signed_in' ? account.displayName : roleLabel[role];
  const profile = profileHref[role];
  return (
    <View style={styles.sideFoot}>
      <Pressable accessibilityRole="button" accessibilityLabel="Help and safety" onPress={() => router.navigate('/help' as never)} style={(s: State) => [styles.footLink, s.hovered && styles.footLinkHover]}>
        <Icon name="help" size={18} color={colors.onInkMuted} />
        <Text style={styles.footLinkText}>Help and safety</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={profile ? `Open your profile: ${name}` : name}
        disabled={!profile}
        onPress={() => profile && router.navigate(profile as never)}
        style={(s: State) => [styles.accountCard, s.hovered && profile ? styles.accountCardHover : null]}
      >
        <Avatar name={name} size={36} />
        <View style={styles.accountText}>
          <Text numberOfLines={1} style={styles.accountName}>{name}</Text>
          <Text numberOfLines={1} style={styles.accountRole}>{`${roleLabel[role]} account`}</Text>
        </View>
      </Pressable>
    </View>
  );
}

/** Hide the phone bottom bar while the on-screen keyboard is open (native); web browsers resize the viewport instead. */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const a = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const b = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  return open;
}

/**
 * Role-aware app chrome around the same route tree:
 *  - phone   : compact header (mark, section, notifications, account menu) + bottom bar with the role's key destinations
 *  - tablet  : compact left rail (icons + short labels) + top bar
 *  - desktop : persistent left sidebar (brand, role, grouped navigation, account) + lightweight top bar
 * Navigation items come from navConfig per role; roles are never mixed. One brand system for every role.
 */
export function AdaptiveShell({ role, children }: { role: Role; children: ReactNode }) {
  const breakpoint = useBreakpoint();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const compact = useWindowDimensions().width < 360; // very narrow phones: the mark alone, the section stays in the accessible name
  const keyboardOpen = useKeyboardOpen();
  const items = navFor(role);
  const label = `${roleLabel[role]} navigation`;
  const section = activeItem(items, pathname);
  const hasBell = role === 'freelancer' || role === 'company';
  const layout = useAppearance().current.layout; // the draft while the Theme Studio previews a preset
  const [navOpen, setNavOpen] = useState(false);
  const wideScreen = useWindowDimensions().width >= 1280; // top-nav preset: the wordmark needs room next to the menu
  const [studio, setStudio] = useState(false);

  if (breakpoint === 'phone') {
    return (
      <View style={styles.root}>
        <SkipLink />
        <View style={[styles.topBar, { paddingTop: insets.top + spacing.xs }]}>
          <View style={styles.brandRow}>
            <HomeLink><BrandMark size={32} /></HomeLink>
            {compact ? null : <Text accessibilityRole="header" numberOfLines={1} style={styles.roleTitle}>{section?.label ?? roleLabel[role]}</Text>}
          </View>
          <View style={styles.actions}>
            {hasBell ? <NotificationBell role={role} /> : null}
            <AccountMenu role={role} compact />
          </View>
        </View>
        <View style={styles.content} role="main" nativeID={MAIN_CONTENT_ID}>
          <View key={pathname} pointerEvents="none" {...webMotion({ fhAnim: 'route' })} style={styles.routeBar} />
          {children}
        </View>
        {keyboardOpen ? null : (
          <View style={{ paddingBottom: insets.bottom, backgroundColor: colors.surface }}>
            <NavigationBar items={items.filter((i) => i.mobile)} variant="bottom" accessibilityLabel={label} />
          </View>
        )}
      </View>
    );
  }

  const isDesktop = breakpoint === 'desktop';
  // Layout presets apply to desktop only; tablets keep the rail, phones the bottom bar (handled above).
  const preset = isDesktop ? layout : 'classic';
  const top = preset === 'top';
  const railOnly = !isDesktop || (preset === 'compact' && !navOpen);
  const sideWidth = !isDesktop || preset === 'compact' ? shell.rail : shell.sidebar;

  const sideContent = (
    <>
      {!railOnly ? (
        <View style={styles.sideHead}>
          <HomeLink style={styles.brandRow}>
            {/* Expanded sidebar: full lockup (compact lockup in the Workspace preset). The sidebar is always dark. */}
            <WorkolaLogo lockup={preset === 'workspace' ? 'compact' : 'horizontal'} size={preset === 'workspace' ? 36 : 42} surface="dark" />
          </HomeLink>
          <RolePill role={role} />
        </View>
      ) : (
        <View style={styles.railHead}>
          <HomeLink><BrandMark size={40} onDark /></HomeLink>
          <Text style={styles.railRole}>{roleLabel[role]}</Text>
        </View>
      )}
      <View style={styles.navScroll}>
        <NavigationBar items={items} variant={railOnly ? 'rail' : 'sidebar'} accessibilityLabel={label} showGroups={!railOnly} tone="ink" />
      </View>
      {isDesktop && preset === 'compact' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={navOpen ? 'Collapse navigation' : 'Expand navigation'}
          accessibilityState={{ expanded: navOpen }}
          onPress={() => setNavOpen((v) => !v)}
          style={(st: State) => [styles.footLink, styles.expand, st.hovered && styles.footLinkHover]}
        >
          <Icon name={navOpen ? 'collapse' : 'expand'} size={18} color={colors.onInkMuted} />
          {navOpen ? <Text style={styles.footLinkText}>Collapse</Text> : null}
        </Pressable>
      ) : null}
      {!railOnly ? <SidebarAccount role={role} /> : null}
    </>
  );

  return (
    <View style={top ? styles.root : styles.rootRow}>
      <SkipLink />
      {top ? null : (
        // Compact preset: a fixed-width rail holds the space; the expanded sidebar floats over the content, so the
        // page never jumps when it opens on hover or click.
        <View {...webMotion({ fhShell: '1' })} style={[styles.sideSlot, { width: sideWidth }]}>
          <View
            {...webMotion({ fhShell: '1' })}
            onPointerEnter={preset === 'compact' ? () => setNavOpen(true) : undefined}
            onPointerLeave={preset === 'compact' ? () => setNavOpen(false) : undefined}
            style={[styles.side, { width: railOnly ? sideWidth : shell.sidebar }, preset === 'compact' && navOpen ? styles.sideFloat : null]}
          >
            {sideContent}
          </View>
        </View>
      )}
      <View style={styles.main}>
        <View style={[styles.topBarWide, top && styles.topBarTop]}>
          {top ? (
            <View style={styles.topNavRow}>
              <HomeLink style={styles.brandRow}>
                <WorkolaLogo lockup="horizontal" size={wideScreen ? 38 : 32} />
              </HomeLink>
              <NavigationBar items={items} variant="header" accessibilityLabel={label} />
            </View>
          ) : (
            <View style={styles.crumb}>
              {section?.icon ? <Icon name={section.icon} size={18} color={colors.accent} /> : null}
              <Text numberOfLines={1} style={styles.crumbText}>{section?.label ?? roleLabel[role]}</Text>
            </View>
          )}
          <View style={styles.actions}>
            {isDesktop && hasBell ? <Button label="Customize" icon="appearance" variant="subtle" size="sm" accessibilityLabel="Customize appearance and layout" onPress={() => setStudio(true)} /> : null}
            {isDesktop && !top ? null : <IconButton icon="help" accessibilityLabel="Help and safety" onPress={() => router.navigate('/help' as never)} />}
            {hasBell ? <NotificationBell role={role} /> : null}
            <View style={styles.divider} />
            <AccountMenu role={role} compact={!isDesktop} />
          </View>
        </View>
        <View style={styles.content} role="main" nativeID={MAIN_CONTENT_ID}>
          {/* A short accent bar on every route change: navigation feedback that never blocks input. */}
          <View key={pathname} pointerEvents="none" {...webMotion({ fhAnim: 'route' })} style={styles.routeBar} />
          {children}
        </View>
      </View>
      {studio ? <StudioDrawer onClose={() => setStudio(false)} /> : null}
    </View>
  );
}

/** Desktop "Customize" drawer: the Theme Studio in a right-hand panel over a scrim. Escape or the scrim closes it. */
function StudioDrawer({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <View style={styles.drawerLayer}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close customisation" onPress={onClose} style={styles.scrim} {...webMotion({ fhAnim: 'fade' })} />
      <View {...webMotion({ fhAnim: 'drawer' })} accessibilityRole="none" aria-modal role="dialog" aria-label={`Customize ${BRAND.name}`} style={styles.drawer}>
        <View style={styles.drawerHead}>
          <View style={styles.flex1}>
            <Text accessibilityRole="header" style={styles.drawerTitle}>{`Customize ${BRAND.name}`}</Text>
            <Text style={styles.drawerSub}>Make your workspace yours. Changes preview instantly.</Text>
          </View>
          <IconButton icon="close" accessibilityLabel="Close customisation" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={styles.drawerBody}>
          <ThemeStudio onClose={onClose} inDrawer />
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  rootRow: { flex: 1, flexDirection: 'row', backgroundColor: colors.canvas },
  main: { flex: 1, minWidth: 0 },
  content: { flex: 1 },
  routeBar: { position: 'absolute', left: 0, top: 0, height: 3, width: 0, zIndex: 5, backgroundColor: colors.accent },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.md, paddingBottom: spacing.xs, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border, zIndex: 10 },
  topBarWide: { height: shell.topBar + 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.lg, paddingHorizontal: spacing.xl, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border, zIndex: 10 },
  crumb: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 1, minWidth: 0 },
  crumbText: { fontSize: t.label.size + 1, lineHeight: t.label.line, fontWeight: '600', color: colors.text },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 0 },
  divider: { width: 1, height: 24, backgroundColor: colors.border, marginHorizontal: spacing.xs },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 2, flexShrink: 1, minWidth: 0 },
  roleTitle: { flexShrink: 1, fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text },
  side: { backgroundColor: colors.ink, flex: 1 },
  sideSlot: { zIndex: 20 },
  sideFloat: { position: 'absolute', left: 0, top: 0, bottom: 0, zIndex: 30, ...shadow.raised },
  expand: { marginHorizontal: spacing.sm, marginBottom: spacing.sm, justifyContent: 'center' },
  topBarTop: { height: shell.topBar + 16, paddingHorizontal: spacing.xl },
  topNavRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.lg, minWidth: 0 },
  drawerLayer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 50, flexDirection: 'row', justifyContent: 'flex-end' },
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: colors.overlay },
  drawer: { width: 460, maxWidth: '100%', backgroundColor: colors.canvas, borderLeftWidth: 1, borderLeftColor: colors.border },
  drawerHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, padding: spacing.xl, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  drawerTitle: { fontSize: t.heading.size, lineHeight: t.heading.line, fontWeight: '800', color: colors.text },
  drawerSub: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
  drawerBody: { padding: spacing.xl },
  flex1: { flex: 1, minWidth: 0 },
  sidebar: { width: shell.sidebar },
  rail: { width: shell.rail },
  navScroll: { flex: 1 },
  sideHead: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.md, gap: spacing.md },
  railHead: { alignItems: 'center', gap: spacing.xs, paddingTop: spacing.lg, paddingBottom: spacing.sm },
  railRole: { fontSize: t.overline.size, lineHeight: t.overline.line, fontWeight: '700', color: colors.onInkMuted },
  rolePill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, paddingHorizontal: spacing.sm + 2, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.inkSoft },
  roleDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.gold },
  roleText: { fontSize: t.caption.size, lineHeight: t.caption.line, fontWeight: '700', color: colors.onInk },
  sideFoot: { padding: spacing.md, gap: spacing.xs, borderTopWidth: 1, borderTopColor: colors.inkSoft },
  footLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 40, paddingHorizontal: spacing.md, borderRadius: radius.sm },
  footLinkHover: { backgroundColor: colors.inkSoft },
  footLinkText: { fontSize: t.label.size + 1, lineHeight: t.label.line, color: colors.onInkMuted, fontWeight: '500' },
  accountCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.inkSoft },
  accountCardHover: { backgroundColor: colors.accentPressed },
  accountText: { flexShrink: 1, minWidth: 0 },
  accountName: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '700', color: colors.onInk },
  accountRole: { fontSize: t.caption.size - 1, lineHeight: t.caption.line - 2, color: colors.onInkMuted },
});
