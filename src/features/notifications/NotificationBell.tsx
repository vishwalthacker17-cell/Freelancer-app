import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';

import { POLL_MS, unreadLabel, type NotificationRole } from './notificationModel';
import { getUnreadCount } from './notificationRepository';
import { Button, IconButton } from '@/components';
import { colors, radius, type as t } from '@/theme/tokens';

const PATH: Record<NotificationRole, string> = { freelancer: '/freelancer/accounts/notifications', company: '/company/notifications' };

/**
 * Top-bar entry to the notification centre with the unread count (refreshed every 30 seconds while the app is active).
 * `icon` (default): a bell with a numeric badge; `text`: the original text button. Either way the count is in the name.
 */
export function NotificationBell({ role, appearance = 'icon' }: { role: NotificationRole; appearance?: 'icon' | 'text' }) {
  const router = useRouter();
  const [count, setCount] = useState(0);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    getUnreadCount()
      .then((n) => {
        if (alive) setCount(n);
      })
      .catch(() => {
        /* the badge is a convenience; the centre itself shows errors */
      });
    return () => {
      alive = false;
    };
  }, [tick]);
  useEffect(() => {
    const id = setInterval(() => {
      if (AppState.currentState === 'active') setTick((t) => t + 1);
    }, POLL_MS);
    return () => clearInterval(id);
  }, []);
  const label = count > 0 ? `Notifications, ${count} unread` : 'Notifications';
  const open = () => router.navigate(PATH[role] as never);
  if (appearance === 'text') {
    return <Button label={count > 0 ? `Notifications (${unreadLabel(count)})` : 'Notifications'} accessibilityLabel={label} variant="ghost" compact onPress={open} />;
  }
  return (
    <IconButton
      icon="notifications"
      accessibilityLabel={label}
      onPress={open}
      badge={count > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{unreadLabel(count)}</Text>
        </View>
      ) : undefined}
    />
  );
}

const styles = StyleSheet.create({
  badge: { minWidth: 20, height: 20, paddingHorizontal: 4, borderRadius: radius.pill, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.surface },
  badgeText: { color: colors.onAccent, fontSize: t.overline.size - 1, lineHeight: t.overline.line - 2, fontWeight: '700' },
});
