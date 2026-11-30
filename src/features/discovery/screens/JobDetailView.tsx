import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getJobDetail } from '../discoveryRepository';
import { trackJobView } from '@/features/analytics/analyticsRepository';
import type { JobViewSource } from '@/features/analytics/jobViewSource';
import type { JobDetail } from '../jobDetail';
import { saveJob, unsaveJob } from '@/features/applications/applyRepository';
import { Avatar, Banner, Breadcrumbs, Button, Card, ErrorState, Icon, LoadingState, Screen, StatusBadge, Tag, webMotion } from '@/components';
import { useBreakpoint } from '@/shell';
import { MatchExplanation } from '@/features/matching/screens/MatchExplanation';
import { ReportAction } from '@/features/reports/screens/ReportForm';
import { SafetyTips } from '@/features/reports/screens/SafetyTips';
import { FIELD_NAME, experienceLabel, isoToDeadlineDate, jobTypeLabel } from '@/features/job-posting/jobModel';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

const NP = 'Not provided';
const show = (field: string, v: unknown): string =>
  Array.isArray(v) ? v.join(', ') : v === null || v === undefined || v === '' ? NP : field === 'deadline_at' ? isoToDeadlineDate(String(v)) : String(v).slice(0, 200);

/** The job as a freelancer may read it, with Apply, Save and Report. */
export function JobDetailView({ jobId, source = 'direct' }: { jobId: string; source?: JobViewSource }) {
  const load = useAsync(() => getJobDetail(jobId));
  const tracked = useRef(false);
  const loadedId = load.status === 'ready' ? load.data.id : null;
  useEffect(() => {
    // Record the view once, after the job actually loaded. Fire-and-forget: it can never block or fail the screen.
    if (loadedId && !tracked.current) {
      tracked.current = true;
      trackJobView(loadedId, source);
    }
  }, [loadedId, source]);
  if (load.status === 'loading') return <LoadingState label="Loading job" />;
  if (load.status === 'error') return <ErrorState kind={load.error.kind} onRetry={load.reload} />;
  return <Body d={load.data} />;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <Text style={styles.title}>{title}</Text>
      {children}
    </Card>
  );
}

function Body({ d }: { d: JobDetail }) {
  const router = useRouter();
  const desktop = useBreakpoint() === 'desktop';
  const [saved, setSaved] = useState(d.saved);
  const [busy, setBusy] = useState(false);
  const [bump, setBump] = useState(0); // a short "saved" pop after a successful save/unsave (CSS; off with reduced motion)
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/freelancer/home' as never));
  const required = d.skills.filter((s) => s.requirement === 'required');
  const preferred = d.skills.filter((s) => s.requirement === 'preferred');

  const toggleSave = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      if (saved) await unsaveJob(d.id);
      else await saveJob(d.id);
      if (mounted.current) {
        setSaved(!saved);
        setBump((b) => b + 1);
      }
    } catch (e) {
      if (mounted.current) setMessage({ tone: 'error', text: toAppError(e).message });
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const facts = [d.card.location, jobTypeLabel(d.jobType), experienceLabel(d.experienceLevel)].filter((v) => v && v !== NP);

  // The summary (pay, facts, Apply, Save, Report) is the decision panel: a right-hand column on desktop, first on smaller screens.
  const summary = (
    <Card>
      <Text style={styles.overline}>Pay</Text>
      <View style={styles.payPill}><Text style={styles.pay}>{d.card.pay}</Text></View>
      <View style={styles.tags}>{facts.map((f) => <Tag key={f} label={f} icon={f === 'Remote' ? 'remote' : undefined} tone={f === 'Remote' ? 'teal' : 'neutral'} />)}</View>
      <Text style={styles.small}>{`${d.card.deadline}${d.publishedAt ? ` · Published ${d.publishedAt.slice(0, 10)}` : ''}`}</Text>
      {d.industry || d.role ? <Text style={styles.small}>{[d.industry, d.role].filter(Boolean).join(' · ')}</Text> : null}
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
      {d.applied && d.applicationId ? (
        <Button label="View your application" onPress={() => router.push(`/freelancer/offers/${d.applicationId}` as never)} />
      ) : d.accepting ? (
        <Button label="Apply" onPress={() => router.push(`/freelancer/jobs/${d.id}/apply` as never)} />
      ) : (
        <Button label="Not accepting applications" onPress={() => undefined} disabled />
      )}
      {d.accepting || saved ? (
        <View key={bump} {...webMotion({ fhAnim: bump ? 'bump' : 'none' })}>
          <Button label={saved ? 'Saved ✓ (tap to unsave)' : 'Save job'} icon="saved" variant={saved ? 'subtle' : 'secondary'} onPress={toggleSave} loading={busy} accessibilityLabel={saved ? 'Unsave this job' : 'Save this job'} />
        </View>
      ) : null}
      <ReportAction kind="job" id={d.id} label="Report job" />
    </Card>
  );

  const main = (
    <>
      <MatchExplanation jobId={d.id} />
      <SafetyTips compact />
      <Section title="The work">
        <Text style={styles.text}>{d.description || NP}</Text>
      </Section>
      <Section title="Deliverables">
        <Text style={styles.text}>{d.deliverables || NP}</Text>
        {d.acceptanceCriteria ? <Text style={styles.text}>{`Acceptance criteria: ${d.acceptanceCriteria}`}</Text> : null}
        {d.revisionPolicy ? <Text style={styles.text}>{`Revisions: ${d.revisionPolicy}`}</Text> : null}
      </Section>
      <Section title="Skills">
        <Text style={styles.label}>Required</Text>
        {required.length ? <View style={styles.tags}>{required.map((s) => <Tag key={s.name} label={s.name} tone="accent" />)}</View> : <Text style={styles.text}>{NP}</Text>}
        <Text style={styles.label}>Preferred</Text>
        {preferred.length ? <View style={styles.tags}>{preferred.map((s) => <Tag key={s.name} label={s.name} tone="indigo" />)}</View> : <Text style={styles.text}>{NP}</Text>}
        {d.tools.length ? <Text style={styles.text}>{`Tools: ${d.tools.join(', ')}`}</Text> : null}
      </Section>
      <Section title="Timing">
        <Text style={styles.text}>{`Start date: ${d.startDate || NP}`}</Text>
        <Text style={styles.text}>{`Expected duration: ${d.duration || NP}`}</Text>
        <Text style={styles.text}>{`Working hours / time zone: ${d.workingHours || NP}`}</Text>
      </Section>
      <Section title="Company">
        <View style={styles.row}>
          <Text style={styles.text}>{d.company.name}</Text>
          <StatusBadge label={d.company.badge.label} tone={d.company.badge.tone} />
        </View>
        {d.company.city ? <Text style={styles.small}>{d.company.city}</Text> : null}
        {d.company.description ? <Text style={styles.text}>{d.company.description}</Text> : null}
        {d.company.website ? <Text style={styles.small}>{`Website: ${d.company.website}`}</Text> : null}
        {d.company.id ? <Button label="View company profile" variant="secondary" onPress={() => router.push(`/freelancer/companies/${d.company.id}` as never)} /> : null}
        <Text style={styles.small}>Company contact details are private and are not shown here.</Text>
      </Section>
      {d.revisions.length > 0 ? (
        <Section title="Changes since people started applying">
          {d.revisions.map((r) => (
            <View key={r.revisionNo} style={styles.block}>
              <Text style={styles.text}>{`Change ${r.revisionNo} · ${r.at.slice(0, 10)} · ${r.reason}`}</Text>
              {Object.entries(r.changes).map(([field, c]) => (
                <Text key={field} style={styles.small}>{`${FIELD_NAME[field] ?? field}: ${show(field, c.from)} → ${show(field, c.to)}`}</Text>
              ))}
            </View>
          ))}
        </Section>
      ) : null}
    </>
  );

  return (
    <Screen
      title={d.title}
      subtitle={d.company.name}
      width="wide"
      header={
        <View style={styles.hero}>
          <View style={styles.heroBand} />
          <View style={styles.head}>
            <Button label="Back" variant="ghost" icon="back" accessibilityLabel="Back to the previous page" onPress={back} />
            <Breadcrumbs items={[{ label: 'Dashboard', href: '/freelancer/home' }, ...(d.applied && d.applicationId ? [{ label: 'Applications', href: '/freelancer/offers' as const }] : []), { label: d.title }]} />
          </View>
          <View style={styles.heroRow}>
            <Avatar name={d.company.name} size={64} square />
            <View style={styles.heroText}>
              <Text accessibilityRole="header" style={styles.heroTitle}>{d.title}</Text>
              <View style={styles.row}>
                <Text style={styles.company}>{d.company.name}</Text>
                <StatusBadge label={d.company.badge.label} tone={d.company.badge.tone} />
              </View>
              <View style={styles.row}>
                <Icon name="clock" size={14} color={colors.textMuted} />
                <Text style={styles.small}>{`${d.card.deadline}${d.publishedAt ? ` · Published ${d.publishedAt.slice(0, 10)}` : ''}`}</Text>
              </View>
            </View>
          </View>
        </View>
      }
    >
      {!d.accepting ? <Banner tone="warning">{d.applied ? 'This job is no longer accepting applications. You applied to it earlier.' : 'This job is no longer accepting applications.'}</Banner> : null}
      {d.applied && d.accepting ? <Banner tone="info">You have applied to this job.</Banner> : null}
      {desktop ? (
        <View style={styles.twoCol}>
          <View style={styles.mainCol}>{main}</View>
          <View style={styles.aside}>{summary}</View>
        </View>
      ) : (
        <>
          {summary}
          {main}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text },
  pay: { fontSize: t.heading.size, lineHeight: t.heading.line, fontWeight: '800', color: colors.goldOnTint },
  payPill: { alignSelf: 'flex-start', paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.md, backgroundColor: colors.goldTint },
  overline: { fontSize: t.overline.size, lineHeight: t.overline.line, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.8 },
  hero: { backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, padding: spacing.xl, paddingTop: spacing.md, gap: spacing.md, overflow: 'hidden' },
  heroBand: { position: 'absolute', left: 0, right: 0, top: 0, height: 6, backgroundColor: colors.accent },
  heroRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg, flexWrap: 'wrap' },
  heroText: { flex: 1, minWidth: 220, gap: spacing.xs },
  heroTitle: { fontSize: 28, lineHeight: 36, fontWeight: '800', color: colors.text, letterSpacing: -0.5 },
  company: { fontSize: t.bodyStrong.size, lineHeight: t.bodyStrong.line, fontWeight: '600', color: colors.textMuted },
  text: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.text },
  label: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.text },
  small: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, flexWrap: 'wrap', marginLeft: -spacing.md },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  twoCol: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xl },
  mainCol: { flex: 1, minWidth: 0, gap: spacing.lg },
  aside: { width: 340 },
  block: { gap: spacing.sm },
});
