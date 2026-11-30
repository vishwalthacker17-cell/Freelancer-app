import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';

import {
  ALL_CATEGORIES, CATEGORY_LABEL, CHANNEL_NOTICE, POLL_MS, ROLE_CATEGORIES, mergeNotifications, when,
  type NotificationCategory, type NotificationItem, type NotificationRole, type Preferences,
} from '../notificationModel';
import { getPreferences, listNotifications, markAllRead, markRead, setPreference } from '../notificationRepository';
import { Banner, Button, Card, EmptyState, ErrorState, Icon, LoadingState, Screen, StatusBadge, type IconName } from '@/components';
import { toAppError, type AppError } from '@/lib/errors';
import { colors, fontSize, lineHeight, radius, spacing } from '@/theme/tokens';

/** A decorative icon tile per notification topic (the title always says what happened). */
function topicIcon(type: string, category: string): { icon: IconName; bg: string; fg: string } {
  const k = `${category} ${type}`;
  if (/project|task|milestone|deliverable|message|file/.test(k)) return { icon: 'projects', bg: colors.tealTint, fg: colors.tealOnTint };
  if (/hire|shortlist|status|application|applied/.test(k)) return { icon: 'applications', bg: colors.accentTint, fg: colors.accentOnTint };
  if (/job|post|deadline/.test(k)) return { icon: 'jobs', bg: colors.indigoTint, fg: colors.indigoOnTint };
  if (/verif|account|security/.test(k)) return { icon: 'lock', bg: colors.goldTint, fg: colors.goldOnTint };
  return { icon: 'notifications', bg: colors.surfaceMuted, fg: colors.textMuted };
}

/**
 * In-app notification centre for one role. Items come from the database only (the app never creates one); an item about
 * something the viewer may no longer open arrives as a neutral placeholder with no route. Opening an item marks it read,
 * then goes to its authorised screen. The list refreshes every 30 seconds while open.
 */
export function NotificationCentre({ role }: { role: NotificationRole }) {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [showPrefs, setShowPrefs] = useState(false);
  const [version, setVersion] = useState(0); // bumps after "mark all read" so both views refetch
  return (
    <Screen title="Notifications" subtitle="Updates about your jobs, applications and projects." width="reading">
      <View style={styles.row} accessibilityRole="tablist">
        <Button label="All" variant={filter === 'all' ? 'primary' : 'secondary'} onPress={() => setFilter('all')} />
        <Button label="Unread" variant={filter === 'unread' ? 'primary' : 'secondary'} onPress={() => setFilter('unread')} />
        <Button label={showPrefs ? 'Hide settings' : 'Notification settings'} variant="secondary" onPress={() => setShowPrefs((v) => !v)} />
      </View>
      {showPrefs ? <PreferencesPanel role={role} /> : null}
      <List key={`${filter}-${version}`} role={role} unreadOnly={filter === 'unread'} onAllRead={() => setVersion((v) => v + 1)} />
    </Screen>
  );
}

function List({ role, unreadOnly, onAllRead }: { role: NotificationRole; unreadOnly: boolean; onAllRead: () => void }) {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<AppError | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [unread, setUnread] = useState(0);
  const [offline, setOffline] = useState(false);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadedOnce = useRef(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  useEffect(() => {
    let alive = true;
    listNotifications(role, { unreadOnly })
      .then((page) => {
        if (!alive) return;
        setItems((cur) => mergeNotifications(cur, page.items));
        if (!loadedOnce.current) setHasMore(page.hasMore);
        loadedOnce.current = true;
        setUnread(page.unreadCount);
        setStatus('ready');
        setOffline(false);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        if (loadedOnce.current) setOffline(true);
        else {
          setLoadError(toAppError(e));
          setStatus('error');
        }
      });
    return () => {
      alive = false;
    };
  }, [role, unreadOnly, tick]);

  useEffect(() => {
    const id = setInterval(() => {
      if (AppState.currentState === 'active') setTick((t) => t + 1);
    }, POLL_MS);
    return () => clearInterval(id);
  }, []);

  const run = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      if (mounted.current) setError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(null);
    }
  };
  const markOne = async (n: NotificationItem) => {
    if (n.readAt) return;
    await markRead(n.id);
    if (!mounted.current) return;
    const at = new Date().toISOString();
    setItems((cur) => cur.map((x) => (x.id === n.id ? { ...x, readAt: at } : x)));
    setUnread((u) => Math.max(0, u - 1));
  };
  const loadMore = () =>
    run('more', async () => {
      const last = items[items.length - 1];
      if (!last) return;
      const page = await listNotifications(role, { unreadOnly, before: { at: last.at, id: last.id } });
      setItems((cur) => mergeNotifications(cur, page.items));
      setHasMore(page.hasMore);
    });

  if (status === 'loading') return <LoadingState label="Loading notifications" />;
  if (status === 'error') return <ErrorState kind={loadError?.kind ?? 'unknown'} onRetry={() => { setStatus('loading'); setTick((t) => t + 1); }} />;
  const shown = unreadOnly ? items.filter((n) => !n.readAt) : items;
  return (
    <View style={styles.list}>
      {offline ? <Banner tone="error">We cannot reach the server. What you see may be out of date. We will keep trying.</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <View style={styles.row}>
        <Text accessibilityLiveRegion="polite" style={styles.small}>{`${unread} unread`}</Text>
        <Button label="Mark all as read" variant="secondary" disabled={unread === 0} loading={busy === 'all'} onPress={() => run('all', async () => { await markAllRead(); onAllRead(); })} />
      </View>
      {shown.length === 0 ? (
        <EmptyState title={unreadOnly ? 'All caught up' : 'No notifications yet'} message={unreadOnly ? 'There is nothing unread.' : 'Updates about your jobs, applications and projects will appear here.'} />
      ) : (
        shown.map((n) => (
          <Card key={n.id} tone={n.readAt ? 'default' : 'accent'}>
            <View style={styles.nHead}>
              <View style={[styles.nIcon, { backgroundColor: topicIcon(n.type, n.category).bg }]}>
                <Icon name={topicIcon(n.type, n.category).icon} size={18} color={topicIcon(n.type, n.category).fg} />
              </View>
              <View style={styles.grow}>
                <View style={styles.row}>
                  <Text style={[styles.title, styles.grow]}>{n.title}</Text>
                  {!n.readAt ? <StatusBadge label="New" tone="info" /> : null}
                </View>
                {n.body ? <Text style={styles.text}>{n.body}</Text> : null}
                <Text style={styles.small}>{when(n.at)}</Text>
              </View>
            </View>
            <View style={styles.row}>
              {n.route ? (
                <Button
                  label="Open"
                  variant="secondary"
                  accessibilityLabel={`Open: ${n.title}`}
                  loading={busy === n.id}
                  onPress={() => run(n.id, async () => { await markOne(n); router.push(n.route as never); })}
                />
              ) : null}
              {!n.readAt ? <Button label="Mark as read" variant="ghost" accessibilityLabel={`Mark as read: ${n.title}`} loading={busy === `r${n.id}`} onPress={() => run(`r${n.id}`, () => markOne(n))} /> : null}
            </View>
          </Card>
        ))
      )}
      {hasMore ? <Button label="Load older notifications" variant="secondary" loading={busy === 'more'} onPress={loadMore} /> : null}
    </View>
  );
}

function PreferencesPanel({ role }: { role: NotificationRole }) {
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    getPreferences()
      .then((p) => {
        if (alive) setPrefs(p);
      })
      .catch((e: unknown) => {
        if (alive) setError(toAppError(e).message);
      });
    return () => {
      alive = false;
    };
  }, [tick]);

  const toggle = async (c: NotificationCategory, next: boolean) => {
    if (busy) return;
    setBusy(c);
    setError(null);
    try {
      await setPreference(c, next);
      setPrefs((p) => (p ? { ...p, [c]: next } : p));
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(null);
    }
  };
  const categories = ROLE_CATEGORIES[role].filter((c) => ALL_CATEGORIES.includes(c));
  return (
    <Card>
      <Text accessibilityRole="header" style={styles.title}>Notification settings</Text>
      <Text style={styles.small}>{CHANNEL_NOTICE}</Text>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {error && !prefs ? <Button label="Retry" variant="secondary" onPress={() => { setError(null); setTick((t) => t + 1); }} /> : null}
      {prefs
        ? categories.map((c) => (
            <View key={c} style={styles.pref}>
              <View style={styles.grow}>
                <Text style={styles.text}>{CATEGORY_LABEL[c].title}</Text>
                <Text style={styles.small}>{CATEGORY_LABEL[c].description}</Text>
              </View>
              <Button
                label={prefs[c] ? 'On' : 'Off'}
                accessibilityLabel={`${CATEGORY_LABEL[c].title}: ${prefs[c] ? 'on' : 'off'}. Press to turn ${prefs[c] ? 'off' : 'on'}`}
                variant={prefs[c] ? 'primary' : 'secondary'}
                loading={busy === c}
                onPress={() => toggle(c, !prefs[c])}
              />
            </View>
          ))
        : !error ? <LoadingState label="Loading settings" /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  nHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  nIcon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  list: { gap: spacing.md },
  pref: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' },
  grow: { flexGrow: 1, flexShrink: 1, minWidth: 180 },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
