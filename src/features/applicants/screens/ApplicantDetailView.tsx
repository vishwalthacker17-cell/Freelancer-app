import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';

import {
  NOT_PROVIDED,
  STATUS_LABEL,
  buildFacts,
  buildSkillEvidence,
  groupSkills,
  orNotProvided,
  type ApplicantDetail,
  type ApplicationStatusName,
  type CandidateSkill,
} from '../applicantDetail';
import { getPortfolioMediaUrl, getSubmittedCvUrl, openApplicantDetail } from '../applicantsRepository';
import { EmployerNotes, ProjectSection } from './PipelineParts';
import { ReportAction } from '@/features/reports/screens/ReportForm';
import { hireApplicant, updateApplicationStatus } from '@/features/applications/applicationsRepository';
import { Avatar, Banner, Breadcrumbs, Button, Card, ErrorState, GradientSurface, Icon, LoadingState, Screen, StatusBadge, Tag, TextField } from '@/components';
import { useBreakpoint } from '@/shell';
import type { StatusTone } from '@/components/StatusBadge';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, radius, spacing } from '@/theme/tokens';

const TONE: Record<ApplicationStatusName, StatusTone> = { applied: 'neutral', viewed: 'info', shortlisted: 'success', rejected: 'danger', hired: 'success' };
const SUPPLIED = 'Freelancer supplied';

/**
 * Employer view of ONE application to a job this company owns. Order: name and
 * headline, summary, skills, experience, portfolio, evidence, location/availability,
 * application note + submitted CV, contact. Everything is the submitted snapshot,
 * labelled "Freelancer supplied". No score, ranking or generated claim.
 */
export function ApplicantDetailView({ jobId, applicationId }: { jobId: string; applicationId: string }) {
  const load = useAsync(() => openApplicantDetail(applicationId));
  if (load.status === 'loading') return <LoadingState label="Opening application" />;
  if (load.status === 'error') return <ErrorState kind={load.error.kind} onRetry={load.reload} />;
  if (load.data.job.id !== jobId) return <ErrorState kind="not_found" />; // the URL's job must be the application's job
  return <DetailBody d={load.data} reload={load.reload} />;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <Text style={styles.title}>{title}</Text>
      {children}
    </Card>
  );
}

function SkillLine({ s }: { s: CandidateSkill }) {
  return (
    <Text style={styles.text}>
      {s.name}
      {s.level ? ` · ${s.level} (self-assessed)` : ''}
      {s.years !== null ? ` · ${s.years} yr` : ''}
      {s.sectors.length ? ` · used in ${s.sectors.join(', ')}` : ''}
      {s.pending ? ' · not yet reviewed' : ''}
    </Text>
  );
}

function GroupedSkills({ groups }: { groups: Map<string, CandidateSkill[]> }) {
  return (
    <>
      {[...groups.entries()].map(([cat, list]) => (
        <View key={cat} style={styles.block}>
          <Text style={styles.small}>{cat}</Text>
          {list.map((s) => (
            <SkillLine key={s.skillId || s.name} s={s} />
          ))}
        </View>
      ))}
    </>
  );
}

function DetailBody({ d, reload }: { d: ApplicantDetail; reload: () => void }) {
  const router = useRouter();
  const desktop = useBreakpoint() === 'desktop';
  const c = d.candidate;
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'reject' | 'hire' | null>(null);
  const [reason, setReason] = useState('');
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      if (mounted.current) setMessage({ tone: 'error', text: toAppError(e).message });
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const open = (get: () => Promise<string>) =>
    run(async () => {
      await Linking.openURL(await get()); // 60-second link, used immediately
    });

  const evidence = buildSkillEvidence(d);
  const facts = buildFacts(d);
  const { relevant, other } = groupSkills(d);
  const { actions: a } = d;
  const closed = d.application.status === 'rejected' || d.application.status === 'hired';

  // Decision: Hire is the one primary action, Shortlist is secondary and Reject is outlined in red. Reject and Hire both ask for confirmation.
  const decision = (
    <Section title="Decision">
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
      {confirm === 'reject' ? (
        <>
          <Text style={styles.text}>Rejecting is final for this application: the applicant is told, and it cannot be moved forward again.</Text>
          <TextField label="Reason (optional)" value={reason} onChangeText={setReason} maxLength={500} helper="The applicant can see this reason. Keep private remarks out of it." />
          <Button label="Confirm: reject this application" variant="danger" loading={busy} onPress={() => run(async () => { await updateApplicationStatus(d.application.id, 'rejected', reason); setConfirm(null); reload(); })} />
          <Button label="Cancel" variant="ghost" onPress={() => setConfirm(null)} />
        </>
      ) : confirm === 'hire' ? (
        <>
          <Text style={styles.text}>Hiring uses one opening of this job and creates a linked project in Setup. You can activate the project workroom afterwards. The freelancer is notified.</Text>
          <Button label="Confirm: hire this freelancer" loading={busy} onPress={() => run(async () => { await hireApplicant(d.application.id); setConfirm(null); reload(); })} />
          <Button label="Cancel" variant="ghost" onPress={() => setConfirm(null)} />
        </>
      ) : (
        <View style={styles.actions}>
          {a.canHire ? <Button label="Hire" onPress={() => setConfirm('hire')} /> : null}
          {a.canShortlist ? <Button label="Shortlist" variant="secondary" loading={busy} onPress={() => run(async () => { await updateApplicationStatus(d.application.id, 'shortlisted'); reload(); })} /> : null}
          {a.canReject ? <Button label="Reject" variant="dangerOutline" onPress={() => setConfirm('reject')} /> : null}
        </View>
      )}
      {!a.canShortlist && !a.canReject && !a.canHire ? <Text style={styles.small}>No further status changes are available for this application.</Text> : null}
      {closed ? <Text style={styles.small}>{`This application is ${STATUS_LABEL[d.application.status].toLowerCase()}.`}</Text> : null}
      {!closed && !a.canHire ? <Text style={styles.small}>Hiring is not available: the job is not open or has no openings left.</Text> : null}
    </Section>
  );

  const evidenceSection = (
    <Section title="Evidence for this job">
      <Text style={styles.small}>Facts from the submission, in neutral terms. This is not a score or ranking.</Text>
      {evidence.length === 0 ? <Text style={styles.text}>This job lists no required skills to compare.</Text> : null}
      {evidence.map((ev) => (
        <View key={ev.name} style={styles.block}>
          <Text style={styles.sub}>{`${ev.name}: ${ev.label}`}</Text>
          <Text style={styles.small}>{`${ev.category} · ${ev.detail}`}</Text>
          {ev.portfolioTitles.map((t) => (
            <Text key={t} style={styles.small}>{`Portfolio item supplied: ${t}`}</Text>
          ))}
        </View>
      ))}
      {facts.map((f) => (
        <Text key={f.label} style={styles.text}>{`${f.label}: ${f.value}`}</Text>
      ))}
    </Section>
  );

  const main = (
    <>
      <Section title="Summary">
        <Text style={styles.text}>{orNotProvided(c.summary)}</Text>
        {c.experienceSummary ? <Text style={styles.text}>{c.experienceSummary}</Text> : null}
      </Section>

      {evidenceSection}

      <Section title="Skills">
        {c.skills.length === 0 ? <Text style={styles.text}>{NOT_PROVIDED}</Text> : null}
        {relevant.size > 0 ? <Text style={styles.sub}>Skills this job asked for</Text> : null}
        <GroupedSkills groups={relevant} />
        {other.size > 0 ? <Text style={styles.sub}>Other skills listed</Text> : null}
        <GroupedSkills groups={other} />
      </Section>

      <Section title="Portfolio">
        {c.portfolio.length === 0 ? <Text style={styles.text}>{NOT_PROVIDED}</Text> : null}
        {c.portfolio.map((p) => (
          <View key={p.id} style={styles.sample}>
            {p.media.some((m) => m.kind === 'image' && m.ref) ? (
              <View style={styles.thumbs}>
                {p.media.filter((m) => m.kind === 'image' && m.ref).slice(0, 3).map((m) => <SampleThumb key={m.id} mediaRef={m.ref} />)}
              </View>
            ) : null}
            <Text style={styles.sub}>{p.title}</Text>
            <Text style={styles.small}>{`Portfolio work sample · ${SUPPLIED}${p.isRedacted ? ' · Client details redacted' : ''}`}</Text>
            <Text style={styles.text}>{p.summary}</Text>
            <Text style={styles.text}>{`Freelancer's contribution: ${orNotProvided(p.contributionRole)}`}</Text>
            {p.problemBrief ? <Text style={styles.text}>{`Brief: ${p.problemBrief}`}</Text> : null}
            {p.deliverables ? <Text style={styles.text}>{`Delivered: ${p.deliverables}`}</Text> : null}
            <Text style={styles.small}>{`Tools used: ${p.tools.length ? p.tools.join(', ') : NOT_PROVIDED}`}</Text>
            {p.skills.length ? <View style={styles.tags}>{p.skills.map((s) => <Tag key={s} label={s} />)}</View> : null}
            {p.periodStart || p.periodEnd ? <Text style={styles.small}>{`${p.periodStart || '?'} to ${p.periodEnd || '?'}`}</Text> : null}
            {p.outcome ? <Text style={styles.text}>{`Outcome (stated by the freelancer, not verified): ${p.outcome}`}</Text> : null}
            {p.publicUrl ? <Text style={styles.small}>{`Link supplied: ${p.publicUrl}`}</Text> : null}
            {p.media.map((m, i) =>
              m.ref ? <Button key={m.id} label={`Open ${m.kind === 'document' ? 'document' : 'image'} ${i + 1}`} variant="secondary" accessibilityLabel={`Open ${m.kind === 'document' ? 'document' : 'image'} ${i + 1} of ${p.title}`} onPress={() => open(() => getPortfolioMediaUrl(m.ref))} /> : null,
            )}
          </View>
        ))}
      </Section>

      {desktop ? null : decision}

      <Section title="Experience">
        {c.experience.length === 0 ? <Text style={styles.text}>{NOT_PROVIDED}</Text> : null}
        {c.experience.map((e, i) => (
          <View key={`${e.title}-${i}`} style={styles.block}>
            <Text style={styles.sub}>{e.title}</Text>
            <Text style={styles.small}>{`${e.organisation ? `${e.organisation} · ` : ''}${e.start || '?'} to ${e.isCurrent ? 'present' : e.end || '?'} · ${SUPPLIED}`}</Text>
            {e.description ? <Text style={styles.text}>{e.description}</Text> : null}
            {e.responsibilities ? <Text style={styles.text}>{`Responsibilities: ${e.responsibilities}`}</Text> : null}
            {e.outcomes ? <Text style={styles.text}>{`Outcomes: ${e.outcomes}`}</Text> : null}
          </View>
        ))}
      </Section>

      <Section title="Location and availability">
        <Text style={styles.text}>{`Location: ${orNotProvided(c.city)}`}</Text>
        <Text style={styles.text}>{`Availability: ${orNotProvided(c.availability)}`}</Text>
      </Section>

      <Section title="Application note and CV">
        <Text style={styles.text}>{`Note from the applicant: ${orNotProvided(d.application.note)}`}</Text>
        <Text style={styles.small}>{`Submitted CV: ${orNotProvided(d.cv.fileName)} · uploaded ${d.cv.uploadedAt.slice(0, 10)} · this is the exact version attached to the application`}</Text>
        <Button label="Open submitted CV" variant="secondary" onPress={() => open(() => getSubmittedCvUrl(d.cv.ref))} loading={busy} />
      </Section>

      <Section title="Contact details">
        <Text style={styles.text}>{`Phone: ${orNotProvided(c.contactPhone)}`}</Text>
        <Text style={styles.small}>Shared because this freelancer applied to your job. It was provided at the time of the application. Their account email is not shown.</Text>
      </Section>
    </>
  );

  const side = (
    <>
      {desktop ? decision : null}
      {d.application.status === 'hired' ? <ProjectSection applicationId={d.application.id} /> : null}
      <EmployerNotes applicationId={d.application.id} />
      <Section title="Status history">
        {d.history.map((h, i) => (
          <Text key={`${h.at}-${i}`} style={styles.small}>{`${h.at.slice(0, 10)} · ${h.from ? `${STATUS_LABEL[h.from as ApplicationStatusName] ?? h.from} → ` : ''}${STATUS_LABEL[h.to as ApplicationStatusName] ?? h.to}${h.reason ? ` · ${h.reason}` : ''}`}</Text>
        ))}
      </Section>
      <Section title="Concerned about this application?">
        <Text style={styles.small}>You can report an applicant to the moderators. A report does not change their application and is not shared with them.</Text>
        <ReportAction kind="applicant" id={d.application.id} label="Report this applicant" />
      </Section>
    </>
  );

  return (
    <Screen
      title={orNotProvided(c.displayName)}
      subtitle={c.headline || 'Headline: Not provided'}
      width="wide"
      header={
        <View style={styles.headWrap}>
          <View style={styles.head}>
            <Button label="Back to applicants" variant="ghost" icon="back" onPress={() => router.replace(`/company/jobs/${d.job.id}/applicants` as never)} />
            <Breadcrumbs items={[{ label: 'Dashboard', href: '/company/home' }, { label: d.job.title, href: `/company/jobs/${d.job.id}` as never }, { label: 'Applicants', href: `/company/jobs/${d.job.id}/applicants` as never }, { label: orNotProvided(c.displayName) }]} />
          </View>
          <GradientSurface name="hero" style={styles.hero}>
            <View style={styles.heroRow}>
              <View style={styles.avatarRing}><Avatar name={orNotProvided(c.displayName)} size={72} /></View>
              <View style={styles.heroText}>
                <Text style={styles.heroEyebrow}>{`Application for “${d.job.title}” · Applied ${d.application.appliedAt.slice(0, 10)}`}</Text>
                <Text accessibilityRole="header" style={styles.heroTitle}>{orNotProvided(c.displayName)}</Text>
                <Text style={styles.heroSub}>{c.headline || 'Headline: Not provided'}</Text>
                <View style={styles.heroMeta}>
                  <View style={styles.statusChip}><StatusBadge label={STATUS_LABEL[d.application.status]} tone={TONE[d.application.status]} /></View>
                  <Icon name="location" size={14} color={colors.onInkMuted} />
                  <Text style={styles.heroSub}>{orNotProvided(c.city)}</Text>
                </View>
              </View>
            </View>
          </GradientSurface>
        </View>
      }
    >
      <Banner tone="info">{`Everything below was submitted by the freelancer with this application (${SUPPLIED}). The marketplace has not verified it, and nothing here is a rating or recommendation.`}</Banner>
      {desktop ? (
        <View style={styles.twoCol}>
          <View style={styles.mainCol}>{main}</View>
          <View style={styles.aside}>{side}</View>
        </View>
      ) : (
        <>
          {main}
          {side}
        </>
      )}
    </Screen>
  );
}

/** A work-sample image the applicant attached, through a short-lived signed URL (memory only). Tapping opens it full size. */
function SampleThumb({ mediaRef }: { mediaRef: string | null }) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getPortfolioMediaUrl(mediaRef)
      .then((u) => alive && setUri(u))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [mediaRef]);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.thumb}>
      {uri ? <Image source={{ uri }} style={styles.thumbImg} resizeMode="cover" /> : <Icon name="portfolio" size={20} color={colors.accentOnTint} />}
    </View>
  );
}

const styles = StyleSheet.create({
  headWrap: { gap: spacing.sm },
  hero: { borderRadius: radius.xl, padding: spacing.xl },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, flexWrap: 'wrap' },
  avatarRing: { padding: 4, borderRadius: 44, backgroundColor: colors.inkSoft },
  heroText: { flex: 1, minWidth: 220, gap: 4 },
  heroEyebrow: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, fontWeight: '600', color: colors.onInkMuted },
  heroTitle: { fontSize: 28, lineHeight: 36, fontWeight: '800', color: colors.onInk, letterSpacing: -0.5 },
  heroSub: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.onInk },
  heroMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap', marginTop: spacing.xs },
  statusChip: { borderRadius: radius.pill, backgroundColor: colors.surface, paddingHorizontal: 2, paddingVertical: 1, marginRight: spacing.sm },
  thumbs: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  thumb: { width: 132, height: 88, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.accentTint, alignItems: 'center', justifyContent: 'center' },
  thumbImg: { width: '100%', height: '100%' },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  sub: { fontSize: fontSize.body, lineHeight: lineHeight.body, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  block: { gap: spacing.xs },
  sample: { gap: spacing.xs, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  actions: { gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap', marginLeft: -spacing.md },
  twoCol: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xl },
  mainCol: { flex: 1, minWidth: 0, gap: spacing.lg },
  aside: { width: 340, gap: spacing.lg },
});