import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { listReports } from '../reportRepository';
import { CATEGORY_LABEL, STATES, STATE_LABEL, when, type QueueRow, type ReportState } from '../reportModel';
import { Banner, Button, Card, EmptyState, ErrorState, LoadingState, Screen, StatusBadge } from '@/components';
import type { StatusTone } from '@/components/StatusBadge';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

const TONE: Record<ReportState, StatusTone> = { open: 'warning', reviewing: 'info', actioned: 'success', dismissed: 'neutral' };

/** Moderator report queue. Reached only by moderator accounts (the database returns not_found to everyone else). */
export function ModerationQueue() {
  const [filter, setFilter] = useState<ReportState | null>('open');
  return (
    <Screen title="Report queue" subtitle="Reports are private. A report is a request for review, not a finding.">
      <ListBody key={filter ?? 'all'} state={filter} filter={filter} onFilter={setFilter} />
    </Screen>
  );
}

function ListBody({ state, filter, onFilter }: { state: ReportState | null; filter: ReportState | null; onFilter: (s: ReportState | null) => void }) {
  const router = useRouter();
  const first = useAsync(() => listReports(state));
  const [extra, setExtra] = useState<QueueRow[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (first.status === 'loading') return <LoadingState label="Loading reports" />;
  if (first.status === 'error') return <ErrorState kind={first.error.kind} onRetry={first.reload} />;
  const data = first.data;
  const rows = [...data.rows, ...extra];
  const hasMore = more ?? data.hasMore;
  const total = data.counts.open + data.counts.reviewing + data.counts.actioned + data.counts.dismissed;
  const loadMore = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await listReports(state, rows.length);
      setExtra((e) => [...e, ...next.rows]);
      setMore(next.hasMore);
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <View style={styles.row} accessibilityRole="tablist">
        {[...STATES, null].map((s) => (
          <Button key={s ?? 'all'} label={`${s ? STATE_LABEL[s] : 'All'} (${s ? data.counts[s] : total})`} variant={s === filter ? 'primary' : 'secondary'} onPress={() => onFilter(s)} />
        ))}
      </View>
      {rows.length === 0 ? (
        <EmptyState message={state ? `No ${STATE_LABEL[state].toLowerCase()} reports.` : 'No reports yet.'} />
      ) : (
        rows.map((r) => (
          <Card key={r.id}>
            <View style={styles.row}>
              <Text style={[styles.title, styles.grow]}>{r.reference}</Text>
              <StatusBadge label={STATE_LABEL[r.state]} tone={TONE[r.state]} />
            </View>
            <Text style={styles.text}>{`${r.targetType === 'job' ? 'Job' : 'User or company'}: ${r.target}`}</Text>
            <Text style={styles.text}>{CATEGORY_LABEL[r.category] ?? r.category}</Text>
            <Text style={styles.small}>{`Reported ${when(r.createdAt)}${r.hasDetails ? ' · has written details' : ''}`}</Text>
            <Button label="Review" variant="secondary" accessibilityLabel={`Review report ${r.reference}`} onPress={() => router.push(`/admin/reports/${r.id}` as never)} />
          </Card>
        ))
      )}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {hasMore ? <Button label="Load more" variant="secondary" loading={busy} onPress={loadMore} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  grow: { flexGrow: 1, flexShrink: 1 },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
