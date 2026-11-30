import { useRouter } from 'expo-router';
import { jobDetailHref } from '@/features/analytics/jobViewSource';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AVAILABILITY_LABEL, type SavedJob } from '../applyModel';
import { listSavedJobs, unsaveJob } from '../applyRepository';
import { Avatar, Banner, Button, Card, EmptyState, ErrorState, Icon, ResponsiveGrid, Screen, Skeleton, StatusBadge, Tag } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

/** Saved jobs of the signed-in freelancer. Jobs that closed or expired stay listed with an honest label. */
export function SavedJobsScreen() {
  const load = useAsync(() => listSavedJobs(0));
  const router = useRouter();
  const [extra, setExtra] = useState<SavedJob[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (load.status === 'loading') {
    return (
      <Screen title="Saved jobs" subtitle="Jobs you saved to come back to." width="page">
        <View accessibilityRole="progressbar" accessibilityLabel="Loading saved jobs" style={styles.skeletons}>
          {[0, 1].map((i) => <Card key={i}><Skeleton width="60%" height={18} /><Skeleton width="40%" /><Skeleton width="30%" height={20} /></Card>)}
        </View>
      </Screen>
    );
  }
  if (load.status === 'error') return <ErrorState kind={load.error.kind} onRetry={load.reload} />;
  const items = [...load.data.items, ...extra].filter((j) => !removed.includes(j.id));
  const hasMore = more ?? load.data.hasMore;

  const unsave = async (id: string) => {
    if (busy) return;
    setBusy(id);
    setError(null);
    try {
      await unsaveJob(id);
      setRemoved((r) => [...r, id]);
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(null);
    }
  };
  const loadMore = async () => {
    setBusy('more');
    try {
      const next = await listSavedJobs(load.data.items.length + extra.length);
      setExtra((e) => [...e, ...next.items]);
      setMore(next.hasMore);
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen title="Saved jobs" subtitle="Jobs you saved to come back to." width="page">
      {error ? <Banner tone="error">{error}</Banner> : null}
      {items.length === 0 ? (
        <EmptyState title="No saved jobs" message="Use Save job on a job page to keep it here and come back to it later." actionLabel="Browse jobs" onAction={() => router.replace('/freelancer/home' as never)} />
      ) : (
        <ResponsiveGrid minColumnWidth={380}>
        {items.map((j) => {
          const viewable = j.availability === 'open' || j.applied; // closed and expired jobs have no detail page for people who did not apply
          const remote = j.card.location === 'Remote';
          const facts = [j.card.jobType, j.card.experience].filter((v) => v && v !== 'Not provided');
          return (
            <Card key={j.id}>
              <View style={styles.head}>
                <Avatar name={j.card.company} size={44} square />
                <View style={styles.grow}>
                  <Text style={styles.title} numberOfLines={2}>{j.card.title}</Text>
                  <View style={styles.row}>
                    <Text style={styles.company} numberOfLines={1}>{j.card.company}</Text>
                    <StatusBadge label={j.badge.label} tone={j.badge.tone} />
                  </View>
                </View>
              </View>
              <View style={styles.row}>
                <View style={styles.payPill}><Text style={styles.pay}>{j.card.pay}</Text></View>
                {j.card.location !== 'Not provided' ? <Tag label={j.card.location} icon={remote ? 'remote' : 'location'} tone={remote ? 'teal' : 'neutral'} /> : null}
                {facts.map((f) => <Tag key={f} label={f} />)}
              </View>
              {j.card.skills.length ? <View style={styles.row}>{j.card.skills.slice(0, 3).map((sk) => <Tag key={sk} label={sk} tone="accent" />)}</View> : null}
              <View style={styles.meta}>
                <Icon name="clock" size={14} color={colors.textMuted} />
                <Text style={styles.small}>{j.card.deadline}</Text>
                <Icon name="saved" size={14} color={colors.textMuted} />
                <Text style={styles.small}>{`Saved ${j.savedAt.slice(0, 10)}`}</Text>
              </View>
              <View style={styles.row}>
                <StatusBadge label={AVAILABILITY_LABEL[j.availability]} tone={j.availability === 'open' ? 'success' : 'warning'} />
                {j.applied ? <StatusBadge label="You applied" tone="info" /> : null}
              </View>
              {j.availability !== 'open' ? <Text style={styles.small}>This job is not accepting applications any more. It is kept here as a record.</Text> : null}
              <View style={styles.actions}>
                {viewable ? <Button label="View job" size="sm" variant="secondary" accessibilityLabel={`View job: ${j.card.title}`} onPress={() => router.push(jobDetailHref(j.id, 'saved') as never)} /> : null}
                {j.availability === 'open' && !j.applied ? <Button label="Apply" size="sm" icon="forward" iconPosition="end" accessibilityLabel={`Apply: ${j.card.title}`} onPress={() => router.push(`/freelancer/jobs/${j.id}/apply` as never)} /> : null}
                <Button label="Remove" size="sm" variant="ghost" icon="delete" accessibilityLabel={`Remove from saved: ${j.card.title}`} onPress={() => unsave(j.id)} loading={busy === j.id} />
              </View>
            </Card>
          );
        })}
        </ResponsiveGrid>
      )}
      {hasMore ? <Button label="Load more" variant="secondary" onPress={loadMore} loading={busy === 'more'} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text },
  pay: { fontSize: t.label.size + 1, lineHeight: t.label.line, fontWeight: '800', color: colors.goldOnTint },
  payPill: { paddingHorizontal: spacing.sm + 2, paddingVertical: 4, borderRadius: radius.sm, backgroundColor: colors.goldTint },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  grow: { flex: 1, minWidth: 0, gap: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.borderSubtle },
  skeletons: { gap: spacing.md },
  company: { flexShrink: 1, fontSize: t.body.size, lineHeight: t.body.line, color: colors.textMuted },
  small: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
});
