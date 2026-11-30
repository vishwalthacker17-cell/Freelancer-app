import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { listMyJobs } from '../jobManageRepository';
import { STATE_LABEL, type JobList, type JobRow, type JobState } from '../jobModel';
import { Banner, Button, Card, EmptyState, ErrorState, GradientSurface, Icon, ResponsiveGrid, Screen, SegmentTabs, Skeleton, StatCard, StatusBadge, type IconName } from '@/components';
import { SetupBanner, useAccount } from '@/features/auth';
import { PublishBlockedNotice } from '@/features/company-profile/screens/PublishBlockedNotice';
import type { StatusTone } from '@/components/StatusBadge';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { useBreakpoint } from '@/shell';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

const TONE: Record<JobState, StatusTone> = { draft: 'neutral', open: 'success', closed: 'warning', filled: 'info' };
const FILTERS: (JobState | null)[] = [null, 'draft', 'open', 'closed', 'filled'];
const STATE_ICON: Record<JobState, { icon: IconName; bg: string; fg: string }> = {
  draft: { icon: 'edit', bg: colors.surfaceMuted, fg: colors.textMuted },
  open: { icon: 'jobs', bg: colors.accentTint, fg: colors.accentOnTint },
  closed: { icon: 'lock', bg: colors.goldTint, fg: colors.goldOnTint },
  filled: { icon: 'hire', bg: colors.tealTint, fg: colors.tealOnTint },
};

/**
 * Company Home: the hiring overview. A branded header with the one primary action, real counts per post state, then
 * Your Posts. Draft / Open / Closed / Filled, deadline and real application counts. "Add a post" is the one
 * primary action: in the page header on larger screens, full width under the title on phones.
 */
export function PostsList() {
  const router = useRouter();
  const wide = useBreakpoint() !== 'phone';
  const [filter, setFilter] = useState<JobState | null>(null);
  const account = useAccount();
  const company = account.status === 'signed_in' ? account.displayName : '';
  const add = <Button label="Add a post" icon="add" onPress={() => router.push('/company/post/new' as never)} />;
  return (
    <Screen
      title="Hiring overview"
      width="wide"
      header={
        <GradientSurface name="ink" style={[styles.hero, !wide && styles.heroPhone]}>
          <View style={styles.heroGlow} />
          <View style={[styles.heroRow, !wide && styles.cardCol]}>
            <View style={styles.heroText}>
              {company ? <Text style={styles.heroEyebrow}>{company}</Text> : null}
              <Text accessibilityRole="header" style={[styles.heroTitle, !wide && styles.heroTitlePhone]}>Hiring overview</Text>
              <Text style={styles.heroSub}>Manage your posts, review applicants and open project workrooms for the people you hire.</Text>
            </View>
            {add}
          </View>
        </GradientSurface>
      }
    >
      <SetupBanner />
      <PublishBlockedNotice />
      <Body key={filter ?? 'all'} filter={filter} onFilter={setFilter} wide={wide} />
    </Screen>
  );
}

function Body({ filter, onFilter, wide }: { filter: JobState | null; onFilter: (f: JobState | null) => void; wide: boolean }) {
  const router = useRouter();
  const first = useAsync(() => listMyJobs({ state: filter }));
  const [extra, setExtra] = useState<JobRow[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (first.status === 'loading') {
    return (
      <View accessibilityRole="progressbar" accessibilityLabel="Loading your posts" style={styles.list}>
        {[0, 1, 2].map((i) => <Card key={i}><Skeleton width="50%" height={18} /><Skeleton width="30%" /><Skeleton width="70%" /></Card>)}
      </View>
    );
  }
  if (first.status === 'error') return <ErrorState kind={first.error.kind} onRetry={first.reload} />;
  const data: JobList = first.data;
  const rows = [...data.items, ...extra];
  const hasMore = more ?? data.hasMore;
  const loadMore = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await listMyJobs({ state: filter, offset: rows.length });
      setExtra((e) => [...e, ...next.items]);
      setMore(next.hasMore);
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const totalAll = data.counts.draft + data.counts.open + data.counts.closed + data.counts.filled;
  const tabs = FILTERS.map((f) => ({ key: f ?? 'all', label: `${f ? STATE_LABEL[f] : 'All'} (${f ? data.counts[f] : totalAll})` }));

  // Applicant totals are summed only when every post is loaded (All, no further page), so the number is never partial.
  const complete = filter === null && !hasMore;
  const unseen = rows.reduce((n, r) => n + (r.state === 'draft' ? 0 : r.newCount), 0);
  const applications = rows.reduce((n, r) => n + (r.state === 'draft' ? 0 : r.applicationCount), 0);

  return (
    <>
      <ResponsiveGrid minColumnWidth={wide ? 200 : 150} gap={spacing.md}>
        <StatCard label="Open posts" value={data.counts.open} icon="jobs" tone="accent" />
        {complete ? <StatCard label="Applications" value={applications} icon="applicants" tone="indigo" /> : null}
        {complete ? <StatCard label="Not yet viewed" value={unseen} icon="view" tone="coral" /> : null}
        <StatCard label="Drafts" value={data.counts.draft} icon="edit" tone="neutral" />
        <StatCard label="Filled" value={data.counts.filled} icon="hire" tone="teal" />
      </ResponsiveGrid>
      <Text accessibilityRole="header" style={styles.section}>Your Posts</Text>
      <SegmentTabs accessibilityLabel="Filter posts by state" options={tabs} value={filter ?? 'all'} onChange={(k) => onFilter(k === 'all' ? null : (k as JobState))} />
      {rows.length === 0 ? (
        totalAll === 0 ? (
          <EmptyState title="No posts yet" message="Post your first job to start receiving applications." actionLabel="Post your first job" onAction={() => router.push('/company/post/new' as never)} />
        ) : (
          <EmptyState message={`No ${filter ? STATE_LABEL[filter].toLowerCase() : ''} posts.`} />
        )
      ) : (
        rows.map((r) => (
          <Card key={r.id}>
            <View style={[styles.cardRow, !wide && styles.cardCol]}>
              <View style={[styles.stateTile, { backgroundColor: STATE_ICON[r.state].bg }]}>
                <Icon name={STATE_ICON[r.state].icon} size={22} color={STATE_ICON[r.state].fg} />
              </View>
              <View style={styles.info}>
                <View style={styles.row}>
                  <Text style={[styles.title, styles.grow]}>{r.title}</Text>
                  <StatusBadge label={STATE_LABEL[r.state]} tone={TONE[r.state]} />
                </View>
                <View style={styles.row}>
                  <View style={styles.payPill}><Text style={styles.pay}>{r.pay}</Text></View>
                  <Icon name="clock" size={14} color={colors.textMuted} />
                  <Text style={[styles.small, styles.grow]}>
                  {r.state === 'draft'
                    ? 'Draft: not visible to freelancers'
                    : `Deadline ${r.deadlineAt ? r.deadlineAt.slice(0, 10) : 'Not provided'}${r.state === 'open' && !r.acceptingApplications ? ' · deadline passed, not accepting applications' : ''}`}
                  </Text>
                </View>
                {r.state !== 'draft' ? (
                  <View style={styles.metrics} accessibilityLabel={`${r.applicationCount} ${r.applicationCount === 1 ? 'application' : 'applications'}${r.newCount > 0 ? `, ${r.newCount} not yet viewed` : ''}, ${r.hiresCount} of ${r.openings} ${r.openings === 1 ? 'opening' : 'openings'} filled`}>
                    <Metric icon="applicants" text={`${r.applicationCount} ${r.applicationCount === 1 ? 'application' : 'applications'}`} />
                    {r.newCount > 0 ? <Metric icon="view" text={`${r.newCount} not yet viewed`} strong /> : null}
                    <Metric icon="hire" text={`${r.hiresCount} of ${r.openings} ${r.openings === 1 ? 'opening' : 'openings'} filled`} />
                  </View>
                ) : null}
              </View>
              <View style={[styles.actions, wide && styles.actionsWide]}>
                {r.state !== 'draft' ? (
                  <Button
                    label={r.applicationCount > 0 ? `View applicants (${r.applicationCount})` : 'View applicants'}
                    accessibilityLabel={`View applicants for ${r.title}: ${r.applicationCount}`}
                    onPress={() => router.push(`/company/jobs/${r.id}/applicants` as never)}
                  />
                ) : null}
                {r.state !== 'draft' && r.newCount > 0 ? (
                  <Button label={`New (${r.newCount})`} accessibilityLabel={`Applications not yet viewed for ${r.title}: ${r.newCount}`} variant="secondary" onPress={() => router.push(`/company/jobs/${r.id}/applicants?status=applied` as never)} />
                ) : null}
                <Button label={r.state === 'draft' ? 'Continue editing' : 'Manage post'} variant="secondary" onPress={() => router.push((r.state === 'draft' ? `/company/post/${r.id}` : `/company/jobs/${r.id}`) as never)} />
              </View>
            </View>
          </Card>
        ))
      )}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {hasMore ? <Button label="Load more" variant="secondary" onPress={loadMore} loading={busy} /> : null}
    </>
  );
}

function Metric({ icon, text, strong = false }: { icon: IconName; text: string; strong?: boolean }) {
  return (
    <View style={[styles.metric, strong && styles.metricStrong]}>
      <Icon name={icon} size={14} color={strong ? colors.coralOnTint : colors.textMuted} />
      <Text style={[styles.metricText, strong && styles.metricTextStrong]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: spacing.xxl },
  heroPhone: { padding: spacing.lg, borderRadius: radius.lg },
  heroGlow: { position: 'absolute', right: -40, top: -100, width: 280, height: 280, borderRadius: 140, backgroundColor: colors.accent, opacity: 0.35 },
  heroRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.lg },
  heroText: { flexShrink: 1, gap: spacing.xs, maxWidth: 640 },
  heroEyebrow: { fontSize: t.overline.size, lineHeight: t.overline.line, fontWeight: '700', color: colors.gold, textTransform: 'uppercase', letterSpacing: 0.8 },
  heroTitle: { fontSize: 32, lineHeight: 40, fontWeight: '800', color: colors.onInk, letterSpacing: -0.6 },
  heroTitlePhone: { fontSize: 24, lineHeight: 30 },
  heroSub: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.onInkMuted },
  section: { fontSize: t.heading.size, lineHeight: t.heading.line, fontWeight: '700', color: colors.text },
  list: { gap: spacing.md },
  stateTile: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  payPill: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.sm, backgroundColor: colors.goldTint, marginRight: spacing.sm },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  metric: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.sm + 2, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
  metricStrong: { backgroundColor: colors.coralTint },
  metricText: { fontSize: t.caption.size, lineHeight: t.caption.line, fontWeight: '600', color: colors.text },
  metricTextStrong: { color: colors.coralOnTint },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  cardCol: { flexDirection: 'column', alignItems: 'stretch' },
  info: { flex: 1, gap: spacing.xs + 2, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  actionsWide: { flexDirection: 'column', alignItems: 'stretch', minWidth: 200 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  grow: { flexGrow: 1, flexShrink: 1 },
  title: { fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text },
  pay: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '800', color: colors.goldOnTint },
  text: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.text },
  small: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
});
