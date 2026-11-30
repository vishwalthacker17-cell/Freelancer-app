import { useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type PressableStateCallbackType } from 'react-native';

import { appearanceHref, profileHref, roleLabel } from './navConfig';
import { Avatar, Icon, type IconName } from '@/components';
import { useAccount, type Role } from '@/features/auth';
import { colors, radius, shadow, spacing, touchTarget, type as t } from '@/theme/tokens';

type State = PressableStateCallbackType & { hovered?: boolean };
type Entry = { key: string; label: string; icon: IconName; href?: Href; action?: 'signOut'; danger?: boolean };

const NOTIFICATIONS: Partial<Record<Role, Href>> = { freelancer: '/freelancer/accounts/notifications', company: '/company/notifications' };

/** Menu entries for a role: only existing routes and the existing sign-out. */
// Prompt 5: View profile, Edit profile, Appearance, Account settings, Help, Sign out (existing destinations only).
// Freelancer: view = the "how companies see me" preview; edit = profile sections; account settings = the accounts hub
// (CV, PAN, notifications, plans). Company: view = company profile overview; edit = company details; account
// settings = notification settings (the only company account setting that exists).
const MENU: Partial<Record<Role, { view: Href; edit: Href; settings: Href }>> = {
  freelancer: { view: '/freelancer/accounts/profile/preview', edit: '/freelancer/accounts/profile', settings: '/freelancer/accounts' },
  company: { view: '/company/profile', edit: '/company/profile/details', settings: '/company/notifications' },
};

function entriesFor(role: Role): Entry[] {
  const list: Entry[] = [];
  const m = MENU[role];
  if (m) {
    list.push({ key: 'view', label: role === 'company' ? 'View company profile' : 'View profile', icon: 'view', href: m.view });
    list.push({ key: 'edit', label: role === 'company' ? 'Edit company details' : 'Edit profile', icon: 'edit', href: m.edit });
  } else {
    const profile = profileHref[role];
    if (profile) list.push({ key: 'profile', label: 'Profile', icon: 'profile', href: profile });
  }
  const look = appearanceHref[role];
  if (look) list.push({ key: 'appearance', label: 'Appearance and themes', icon: 'appearance', href: look });
  if (m) list.push({ key: 'account', label: role === 'company' ? 'Account settings (notifications)' : 'Account settings', icon: 'settings', href: m.settings });
  else if (NOTIFICATIONS[role]) list.push({ key: 'notifications', label: 'Notifications', icon: 'notifications', href: NOTIFICATIONS[role] });
  list.push({ key: 'help', label: 'Help and safety', icon: 'help', href: '/help' });
  list.push({ key: 'signout', label: 'Sign out', icon: 'signOut', action: 'signOut', danger: true });
  return list;
}

/**
 * Account trigger (avatar, plus name and role on wide screens) and its dropdown. Closes on Escape (web), on a press
 * outside, and after a choice; focus moves into the menu when it opens and back to the trigger when it closes.
 */
export function AccountMenu({ role, compact = false }: { role: Role; compact?: boolean }) {
  const router = useRouter();
  const account = useAccount();
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ top: number; right: number }>({ top: 64, right: spacing.lg });
  const triggerRef = useRef<ComponentRef<typeof Pressable>>(null);
  const firstRef = useRef<ComponentRef<typeof Pressable>>(null);
  const name = account.status === 'signed_in' ? account.displayName : '';

  const show = () => {
    triggerRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => {
      setAnchor({ top: y + h + 6, right: Math.max(spacing.sm, width - (x + w)) });
      setOpen(true);
    });
  };
  const close = () => {
    setOpen(false);
    if (Platform.OS === 'web') setTimeout(() => (triggerRef.current as unknown as HTMLElement | null)?.focus?.(), 0);
  };

  useEffect(() => {
    if (!open || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    const t0 = setTimeout(() => (firstRef.current as unknown as HTMLElement | null)?.focus?.(), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      clearTimeout(t0);
    };
  }, [open]);

  const choose = (e: Entry) => {
    setOpen(false);
    if (e.action === 'signOut') void account.signOut();
    else if (e.href) router.navigate(e.href as never);
  };

  return (
    <>
      <Pressable
        ref={triggerRef}
        accessibilityRole="button"
        accessibilityLabel={`Account menu for ${name || roleLabel[role]}`}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        aria-haspopup="menu"
        onPress={() => (open ? close() : show())}
        style={(s: State) => [styles.trigger, compact && styles.triggerCompact, s.hovered && styles.triggerHover]}
      >
        <Avatar name={name || roleLabel[role]} size={32} />
        {compact ? null : (
          <View style={styles.who}>
            <Text numberOfLines={1} style={styles.name}>{name || roleLabel[role]}</Text>
            <Text numberOfLines={1} style={styles.role}>{roleLabel[role]}</Text>
          </View>
        )}
        {compact ? null : <Icon name="chevronDown" size="sm" color={colors.textMuted} />}
      </Pressable>

      <Modal visible={open} transparent animationType="none" onRequestClose={close}>
        <Pressable accessibilityLabel="Close account menu" style={styles.backdrop} onPress={close} />
        <View accessibilityLabel="Account menu" style={[styles.menu, { top: anchor.top, right: anchor.right }]}>
          <View style={styles.menuHead}>
            <Text numberOfLines={1} style={styles.menuName}>{name || roleLabel[role]}</Text>
            <Text style={styles.role}>{`${roleLabel[role]} account`}</Text>
          </View>
          {entriesFor(role).map((e, i) => (
            <Pressable
              key={e.key}
              ref={i === 0 ? firstRef : undefined}
              accessibilityRole="button"
              accessibilityLabel={e.label}
              onPress={() => choose(e)}
              style={(s: State) => [styles.item, e.danger && styles.itemDanger, s.hovered && styles.itemHover]}
            >
              <Icon name={e.icon} size={18} color={e.danger ? colors.danger : colors.textMuted} />
              <Text style={[styles.itemText, e.danger && styles.dangerText]}>{e.label}</Text>
            </Pressable>
          ))}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: touchTarget, paddingLeft: spacing.xs, paddingRight: spacing.sm, borderRadius: radius.pill, maxWidth: 240 },
  triggerCompact: { paddingRight: spacing.xs },
  triggerHover: { backgroundColor: colors.surfaceMuted },
  who: { flexShrink: 1, minWidth: 0 },
  name: { fontSize: t.label.size, lineHeight: t.label.line - 2, fontWeight: '700', color: colors.text },
  role: { fontSize: t.caption.size - 1, lineHeight: t.caption.line - 2, color: colors.textMuted },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  menu: { position: 'absolute', width: 264, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingVertical: spacing.xs, ...shadow.raised },
  menuHead: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle, marginBottom: spacing.xs },
  menuName: { fontSize: t.label.size + 1, lineHeight: t.label.line, fontWeight: '700', color: colors.text },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touchTarget, paddingHorizontal: spacing.lg },
  itemDanger: { borderTopWidth: 1, borderTopColor: colors.borderSubtle, marginTop: spacing.xs },
  itemHover: { backgroundColor: colors.surfaceMuted },
  itemText: { fontSize: t.label.size + 1, lineHeight: t.label.line, color: colors.text, fontWeight: '500' },
  dangerText: { color: colors.danger },
});
