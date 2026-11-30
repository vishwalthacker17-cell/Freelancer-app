// In-app notification reads and read-state changes. Notifications are created only by the database; a client can read
// its own, mark them read and change its own preferences. Nothing here logs titles, bodies or routes.
import { parseNotificationPage, parsePreferences, type NotificationCategory, type NotificationPage, type NotificationRole, type Preferences } from './notificationModel';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import { isUuid } from '@/lib/validation';

async function guard<T>(tag: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe(tag, e);
    throw toAppError(e);
  }
}

export const listNotifications = (role: NotificationRole, opts: { unreadOnly?: boolean; before?: { at: string; id: string } } = {}): Promise<NotificationPage> =>
  guard('notifications.list', async () => {
    const { data, error } = await getSupabase().rpc('list_my_notifications', {
      p_unread_only: opts.unreadOnly === true, p_limit: 25,
      ...(opts.before ? { p_before_at: opts.before.at, p_before_id: opts.before.id } : {}),
    });
    if (error) throw error;
    return parseNotificationPage(data, role);
  });

export const getUnreadCount = (): Promise<number> =>
  guard('notifications.count', async () => {
    const { data, error } = await getSupabase().rpc('unread_notification_count');
    if (error) throw error;
    return typeof data === 'number' ? data : 0;
  });

export const markRead = (id: string): Promise<void> => {
  if (!isUuid(id)) throw new AppError('not_found', 'We could not find that notification.', 'bad_id');
  return guard('notifications.markRead', async () => {
    const { error } = await getSupabase().rpc('mark_notification_read', { p_id: id });
    if (error) throw error;
  });
};

export const markAllRead = (): Promise<number> =>
  guard('notifications.markAll', async () => {
    const { data, error } = await getSupabase().rpc('mark_all_notifications_read');
    if (error) throw error;
    return typeof data === 'number' ? data : 0;
  });

export const getPreferences = (): Promise<Preferences> =>
  guard('notifications.prefs', async () => {
    const { data, error } = await getSupabase().rpc('get_notification_preferences');
    if (error) throw error;
    return parsePreferences(data);
  });

export const setPreference = (category: NotificationCategory, enabled: boolean): Promise<void> =>
  guard('notifications.setPref', async () => {
    const { error } = await getSupabase().rpc('set_notification_preference', { p_category: category, p_enabled: enabled });
    if (error) throw error;
  });
