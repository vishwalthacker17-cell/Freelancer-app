import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { STATUS_LABEL, experienceLine, orNotProvided, portfolioLine, type ApplicantList as ListData, type ApplicantRow, type ApplicationStatusName, type StatusCounts } from '../applicantDetail';
import { listJobApplicants } from '../applicantsRepository';
import { Avatar, Banner, Button, Card, EmptyState, ErrorState, Icon, ResponsiveGrid, Screen, SegmentTabs, Skeleton, StatCard, StatusBadge, Tag } from '@/components';
import { useBreakpoint } from '@/shell';
import type { StatusTone } from '@/components/StatusBadge';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, radius, spacing } from '@/theme/tokens';

const TONE: Record<ApplicationStatusName, StatusTone> = { applied: 'neutral', viewed: 'info', shortlisted: 'success', rejected: 'danger', hired: 'success' };
const FILTERS: (ApplicationStatusName | null)[] = [null, 'applied', 'viewed', 'shortlisted', 'rejected', 'hired'];

/**
 * Applicants to ONE job the company owns, as a review board: real pipeline counts, status tabs, then one row per
 * candidate with their headline, the skills this job asked for, experience, work samples and status. Newest first.
 * No ranking, scores or counts beyond the real rows.
 */
export function ApplicantList({ jobId, initialStatus = null }: { jobId: string; initialStatus?: ApplicationStatusName | null }) {
  const [filter, setFilter] = useState<ApplicationStatusName | null>(initialStatus);
  const [counts, setCounts] = useState<StatusCounts | null>(null);
  const [jobTitle, setJobTitle] = useState<string | null>(null);
  return (
    <Screen title="Applicants" subtitle="People who applied to this job. Newest first. Not ranked." width="wide" eyebrow="Hiring pipeline" crumbs={[{ label: 'Dashboard', href: '/company/home' }, { label: jobTitle ?? 'Job post', href: `/company/jobs/${jobId}` as never }, { label: 'Applicants' }]}>
      {counts ? (
        <ResponsiveGrid minColumnWidth={170} gap={spacing.md}>
          <StatCard label="Applied" value={counts.all} icon="applicants" tone="accent" onPress={() => setFilter(null)} />
          <StatCard label="Not yet viewed" value={counts.applied} icon="view" tone="coral" onPress={() => setFilter('applied')} />
          <StatCard label="Shortlisted" value={counts.shortlisted} icon="shortlist" tone="gold" onPress={() => setFilter('shortlisted')} />
          <StatCard label="Hired" value={counts.hired} icon="hire" tone="teal" onPress={() => setFilter('hired')} />
        </ResponsiveGrid>
      ) : null}
      <SegmentTabs
        accessibilityLabel="Filter applications by status"
        value={filter ?? 'all'}
        onChange={(k) => setFilter(k === 'all' ? null : (k as ApplicationStatusName))}
        options={FILTERS.map((f) => ({ key: f ?? 'all', label: counts ? `${f ? STATUS_LABEL[f] : 'All'} (${counts[f ?? 'all']})` : f ? STATUS_LABEL[f] : 'All' }))}
      />
      <ListBody key={filter ?? 'all'} jobId={jobId} status={filter} onCounts={setCounts} onTitle={setJobTitle} />
    </Screen>
  );
}

function ListBody({ jobId, status, onCounts, onTitle }: { jobId: string; status: ApplicationStatusName | null; onCounts: (c: StatusCounts) => void; onTitle: (t: string) => void }) {
  const router = useRouter();
  const wide = useBreakpoint() === 'desktop';
  const first = useAsync(async () => {
    const page = await listJobApplicants(jobId, { status });
    onCounts(page.counts);
    onTitle(page.job.title);
    return page;
  });
  const [extra, setExtra] = useState<ApplicantRow[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (first.status === 'loading') {
    return (
      <View accessibilityRole="progressbar" accessibilityLabel="Loading applicants" style={styles.list}>
        {[0, 1, 2].map((i) => (
          <Card key={i}>
            <View style={styles.row}><Skeleton width={48} height={48} /><View style={styles.grow}><Skeleton width="40%" height={18} /><Skeleton width="60%" /></View></View>
          </Card>
        ))}
      </View>
    );
  }
  if (first.status === 'error') return <ErrorState kind={first.error.kind} onRetry={first.reload} />;
  const data: ListData = first.data;
  const rows = [...data.items, ...extra];
  const hasMore = more ?? data.hasMore;

  const loadMore = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await listJobApplicants(jobId, { status, offset: rows.length });
      setExtra((e) => [...e, ...next.items]);
      setMore(next.hasMore);
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Text style={styles.small} accessibilityLiveRegion="polite">{`${data.job.title} · ${data.total} ${data.total === 1 ? 'application' : 'applications'}${status ? ` (${STATUS_LABEL[status]})` : ''}`}</Text>
      {data.job.state === 'filled' || data.job.hiresCount >= data.job.openings ? <Banner tone="info">{`All ${data.job.openings} ${data.job.openings === 1 ? 'opening is' : 'openings are'} filled, so no further hires can be made for this job.`}</Banner> : null}
      {rows.length === 0 ? (
        <EmptyState
          title={status ? 'Nothing here' : 'No applications yet'}
          message={
            status
              ? `No ${STATUS_LABEL[status].toLowerCase()} applications for this job.`
              : data.job.state === 'open'
                ? 'Nobody has applied yet. Applications appear here as freelancers apply, newest first.'
                : 'Nobody applied to this job.'
          }
        />
      ) : (
        rows.map((r) => (
          <Card key={r.applicationId} accessibilityLabel={`Open application from ${orNotProvided(r.displayName)}, ${STATUS_LABEL[r.status]}`} onPress={() => router.push(`/company/jobs/${jobId}/applicants/${r.applicationId}` as never)}>
            <View style={[styles.cand, !wide && styles.candCol]}>
              <View style={[styles.who, wide && styles.whoWide]}>
                <Avatar name={orNotProvided(r.displayName)} size={52} />
                <View style={styles.grow}>
                  <View style={styles.row}>
                    <Text style={styles.name}>{orNotProvided(r.displayName)}</Text>
                    <StatusBadge label={STATUS_LABEL[r.status]} tone={TONE[r.status]} />
                  </View>
                  <Text style={styles.text} numberOfLines={2}>{r.headline || 'Headline: Not provided'}</Text>
                  <View style={styles.metaRow}>
                    <Icon name="location" size={13} color={colors.textMuted} />
                    <Text style={styles.small}>{orNotProvided(r.city)}</Text>
                    <Icon name="calendar" size={13} color={colors.textMuted} />
                    <Text style={styles.small}>{`Applied ${r.appliedAt.slice(0, 10)}`}</Text>
                  </View>
                </View>
              </View>
              <View style={styles.evidence}>
                {r.relevantSkills.length ? (
                  <>
                    <Text style={styles.overline}>Skills this job asked for</Text>
                    <View style={styles.row}>
                      {r.relevantSkills.slice(0, 5).map((s) => <Tag key={s} label={s} tone="accent" />)}
                      {r.relevantSkills.length > 5 ? <Text style={styles.small}>{`+${r.relevantSkills.length - 5} more`}</Text> : null}
                    </View>
                  </>
                ) : (
                  <Text style={styles.small}>Skills this job asked for: none listed</Text>
                )}
                <View style={styles.metaRow}>
                  <Icon name="experience" size={14} color={colors.textMuted} />
                  <Text style={[styles.text, styles.grow]} numberOfLines={2}>{experienceLine(r)}</Text>
                </View>
              </View>
              <View style={styles.side}>
                <WorkSamples count={r.portfolioCount} />
                <View style={styles.open}>
                  <Text style={styles.openText}>View application</Text>
                  <Icon name="chevronRight" size={16} color={colors.onAccent} />
                </View>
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

/**
 * A visual cue for how many work samples the candidate attached (the list carries the count only; the samples
 * themselves, with their media, are on the application page). The text states the real count.
 */
function WorkSamples({ count }: { count: number }) {
  const tiles = Math.min(count, 3);
  return (
    <View style={styles.samples} accessibilityLabel={portfolioLine(count)}>
      {tiles > 0 ? (
        <View style={styles.tiles}>
          {Array.from({ length: tiles }, (_, i) => (
            <View key={i} style={[styles.tile, { backgroundColor: SAMPLE_TINTS[i] ?? colors.accentTint, marginLeft: i === 0 ? 0 : -14 }]}>
              <Icon name="portfolio" size={16} color={colors.accentOnTint} />
            </View>
          ))}
        </View>
      ) : null}
      <Text style={styles.small}>{portfolioLine(count)}</Text>
    </View>
  );
}

const SAMPLE_TINTS = [colors.accentTint, colors.indigoTint, colors.coralTint];

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  cand: { flexDirection: 'row', alignItems: 'center', gap: spacing.xl },
  candCol: { flexDirection: 'column', alignItems: 'stretch', gap: spacing.md },
  who: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  whoWide: { width: 340 },
  evidence: { flex: 1, minWidth: 0, gap: spacing.xs + 2 },
  side: { alignItems: 'flex-end', gap: spacing.sm },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  overline: { fontSize: fontSize.caption - 1, lineHeight: lineHeight.caption - 2, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6 },
  samples: { alignItems: 'flex-end', gap: 4 },
  tiles: { flexDirection: 'row' },
  tile: { width: 44, height: 36, borderRadius: radius.sm, borderWidth: 2, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  open: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.md, backgroundColor: colors.accent },
  openText: { fontSize: fontSize.label, lineHeight: lineHeight.label, fontWeight: '700', color: colors.onAccent },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  grow: { flexGrow: 1, flexShrink: 1 },
  name: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  link: { fontSize: fontSize.body, lineHeight: lineHeight.body, fontWeight: '600', color: colors.accent },
});
