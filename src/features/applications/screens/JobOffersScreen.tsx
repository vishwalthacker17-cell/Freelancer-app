import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { STATUS_LABEL, STATUS_TONE, type OfferRow } from '../applyModel';
import { listMyOffers } from '../applyRepository';
import { StatusTimeline, timelineSteps } from './StatusTimeline';
import { Banner, Button, Card, EmptyState, ErrorState, LoadingState, ResponsiveGrid, Screen, StatusBadge } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, spacing, type as t } from '@/theme/tokens';

/** Applications (route /freelancer/offers, formerly "Job Offers"): the freelancer's own applications and their real status. */
export function JobOffersScreen() {
  const router = useRouter();
  const load = useAsync(() => listMyOffers(0));
  const [extra, setExtra] = useState<OfferRow[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (load.status === 'loading') return <LoadingState label="Loading your applications" />;
  if (load.status === 'error') return <ErrorState kind={load.error.kind} onRetry={load.reload} />;
  const items = [...load.data.items, ...extra];
  const hasMore = more ?? load.data.hasMore;
  const loadMore = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await listMyOffers(items.length);
      setExtra((e) => [...e, ...next.items]);
      setMore(next.hasMore);
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Applications" subtitle="Jobs you applied to and where each one stands." width="page" actions={<Button label="Saved jobs" variant="secondary" icon="saved" onPress={() => router.push('/freelancer/saved' as never)} />}>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {items.length === 0 ? (
        <EmptyState title="No applications yet" message="When you apply to a job it appears here with its status: Applied, Viewed, Shortlisted, Rejected or Hired." actionLabel="Browse jobs" onAction={() => router.replace('/freelancer/home' as never)} />
      ) : (
        <ResponsiveGrid minColumnWidth={420}>
        {items.map((o) => (
          <Card key={o.id}>
            <View style={styles.row}>
              <Text style={[styles.title, styles.grow]}>{o.jobTitle}</Text>
              <StatusBadge label={STATUS_LABEL[o.status]} tone={STATUS_TONE[o.status]} />
            </View>
            <View style={styles.row}>
              <Text style={styles.text}>{o.companyName}</Text>
              <StatusBadge label={o.badge.label} tone={o.badge.tone} />
            </View>
            <Text style={styles.small}>{`Applied ${o.appliedAt.slice(0, 10)}${o.viewedAt ? ` · Viewed ${o.viewedAt.slice(0, 10)}` : ''}${o.jobOpen ? '' : ' · Job no longer open'}`}</Text>
            <StatusTimeline compact steps={timelineSteps(o.status, { appliedAt: o.appliedAt, viewedAt: o.viewedAt })} />
            {o.lastReason ? <Text style={styles.text}>{`Status note: ${o.lastReason}`}</Text> : null}
            <View style={styles.row}>
              <Button label="Open application" accessibilityLabel={`Open application: ${o.jobTitle}`} variant="secondary" onPress={() => router.push(`/freelancer/offers/${o.id}` as never)} />
              {o.projectId ? <Button label="Open project" accessibilityLabel={`Open project: ${o.jobTitle}`} onPress={() => router.push(`/projects/${o.projectId}` as never)} /> : null}
            </View>
          </Card>
        ))}
        </ResponsiveGrid>
      )}
      {hasMore ? <Button label="Load more" variant="secondary" onPress={loadMore} loading={busy} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  grow: { flexGrow: 1, flexShrink: 1 },
  title: { fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text },
  text: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.text },
  small: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
});
