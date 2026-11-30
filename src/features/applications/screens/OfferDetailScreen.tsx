import { useRouter } from 'expo-router';
import { jobDetailHref } from '@/features/analytics/jobViewSource';
import { StyleSheet, Text, View } from 'react-native';

import { STATUS_LABEL, STATUS_TONE, type ApplicationStatus } from '../applyModel';
import { getMyOffer } from '../applyRepository';
import { StatusTimeline, timelineSteps } from './StatusTimeline';
import { Banner, Button, Card, ErrorState, LoadingState, Screen, StatusBadge } from '@/components';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

const label = (s: string) => STATUS_LABEL[s as ApplicationStatus] ?? s;

/** One of the freelancer's own applications: status timeline, note, CV and what the company received. */
export function OfferDetailScreen({ applicationId }: { applicationId: string }) {
  const router = useRouter();
  const load = useAsync(() => getMyOffer(applicationId));
  if (load.status === 'loading') return <LoadingState label="Loading application" />;
  if (load.status === 'error') return <ErrorState kind={load.error.kind} onRetry={load.reload} />;
  const o = load.data;
  const np = 'Not provided';
  return (
    <Screen title={o.job.title} subtitle={o.company.name} width="reading" crumbs={[{ label: 'Applications', href: '/freelancer/offers' }, { label: o.job.title }]} actions={<StatusBadge label={STATUS_LABEL[o.status]} tone={STATUS_TONE[o.status]} />}>
      <Button label="Back to Applications" variant="secondary" onPress={() => router.replace('/freelancer/offers' as never)} />
      <Card>
        <View style={styles.row}>
          <Text style={styles.text}>{o.company.name}</Text>
          <StatusBadge label={o.company.badge.label} tone={o.company.badge.tone} />
        </View>
        <Text style={styles.small}>{`Applied ${o.appliedAt.slice(0, 10)}`}</Text>
        <View style={styles.row}>
          <Button label="View the job" variant="secondary" onPress={() => router.push(jobDetailHref(o.job.id, 'offers') as never)} />
          {o.projectId ? <Button label="Open project" onPress={() => router.push(`/projects/${o.projectId}` as never)} /> : null}
        </View>
        {!o.job.accepting ? <Banner tone="info">This job is not accepting applications any more. Your application is kept.</Banner> : null}
      </Card>

      <Card>
        <Text style={styles.title}>Status</Text>
        <StatusTimeline steps={timelineSteps(o.status, { appliedAt: o.appliedAt, history: o.history })} />
        <Text style={styles.sub}>History</Text>
        {o.history.map((h, i) => (
          <Text key={`${h.at}-${i}`} style={styles.text}>{`${h.at.slice(0, 10)} · ${h.from ? `${label(h.from)} → ` : ''}${label(h.to)}${h.reason ? ` · ${h.reason}` : ''}`}</Text>
        ))}
        <Text style={styles.small}>Only the company can move your application forward. You cannot change its status.</Text>
      </Card>

      <Card>
        <Text style={styles.title}>What you sent</Text>
        <Text style={styles.text}>{`Your note: ${o.note || np}`}</Text>
        <Text style={styles.text}>{`CV: ${o.cv.name}${o.cv.uploadedAt ? ` (uploaded ${o.cv.uploadedAt.slice(0, 10)})` : ''}`}</Text>
        <Text style={styles.text}>{`Headline: ${o.sent.headline || np}`}</Text>
        <Text style={styles.text}>{`City: ${o.sent.city || np}`}</Text>
        <Text style={styles.text}>{`Skills: ${o.sent.skills.length ? o.sent.skills.join(', ') : np}`}</Text>
        <Text style={styles.text}>{`Experience: ${o.sent.experience.length ? o.sent.experience.join(', ') : np}`}</Text>
        <Text style={styles.text}>{`Portfolio: ${o.sent.portfolio.length ? o.sent.portfolio.join(', ') : np}`}</Text>
        <Text style={styles.text}>{`Phone number shared: ${o.sent.phoneShared ? 'Yes' : 'No'}`}</Text>
        <Text style={styles.small}>This is the copy that was sent when you applied. Later edits to your profile or CV do not change it.</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  sub: { fontSize: fontSize.label, lineHeight: lineHeight.label, fontWeight: '700', color: colors.textMuted, marginTop: spacing.sm },
});
