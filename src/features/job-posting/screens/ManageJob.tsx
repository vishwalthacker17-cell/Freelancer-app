import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { JobCardView, JobPreview } from './JobCardView';
import { closeJob, deleteDraft, getMyJob, reviseJobScope } from '../jobManageRepository';
import {
  FIELD_NAME,
  STATE_LABEL,
  cardFromJob,
  deadlineToIso,
  isoToDeadlineDate,
  isValidDate,
  parseTools,
  type JobState,
  type MyJob,
} from '../jobModel';
import { Banner, Button, Card, ErrorState, LoadingState, Screen, StatusBadge, TextField } from '@/components';
import type { StatusTone } from '@/components/StatusBadge';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

const TONE: Record<JobState, StatusTone> = { draft: 'neutral', open: 'success', closed: 'warning', filled: 'info' };
const show = (field: string, v: unknown): string =>
  Array.isArray(v) ? v.join(', ') : v === null || v === undefined || v === '' ? 'Not provided' : field === 'deadline_at' ? isoToDeadlineDate(String(v)) : String(v).slice(0, 200);

/** One post: preview of the saved record, application count, edit / applications / close, and recorded scope changes. */
export function ManageJob({ jobId }: { jobId: string }) {
  const load = useAsync(() => getMyJob(jobId));
  if (load.status === 'loading') return <LoadingState label="Loading your post" />;
  if (load.status === 'error') return <ErrorState kind={load.error.kind} onRetry={load.reload} />;
  return <Body job={load.data} reload={load.reload} />;
}

function Body({ job, reload }: { job: MyJob; reload: () => void }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<'close' | 'delete' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      if (mounted.current) setMessage(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const editable = (job.state === 'draft' || job.state === 'open') && !job.termsLocked;

  return (
    <Screen title={job.title || 'Untitled job'} subtitle="Your post" width="reading" crumbs={[{ label: 'Dashboard', href: '/company/home' }, { label: job.title || 'Untitled job' }]} actions={<StatusBadge label={STATE_LABEL[job.state]} tone={TONE[job.state]} />}>
      <Card>
        <Text style={styles.text}>{job.state === 'draft' ? 'Draft: not visible to freelancers.' : `Deadline: ${isoToDeadlineDate(job.deadlineAt) || 'Not provided'}`}</Text>
        {job.state !== 'draft' ? <Text style={styles.text}>{`${job.applicationCount} ${job.applicationCount === 1 ? 'application' : 'applications'} · ${job.hiresCount} of ${job.openings} hired`}</Text> : null}
        {job.state === 'open' && !job.acceptingApplications ? <Banner tone="warning">The deadline has passed, so this post is not accepting applications. You can close it.</Banner> : null}
        {job.state === 'closed' ? <Banner tone="info">This post is closed and does not accept applications. Existing applications stay available.</Banner> : null}
        {job.state === 'filled' ? <Banner tone="info">All openings are filled. Existing applications stay available.</Banner> : null}
        {job.state === 'draft' && job.issues.length > 0 ? (
          <Banner tone="warning">{`Not ready to publish: ${job.issues.map((i) => i.message).join(' ')}`}</Banner>
        ) : null}
      </Card>

      <JobCardView caption="In the job list, as freelancers see it (from the saved post)" card={cardFromJob(job)} />
      <JobPreview
        data={{
          description: job.description,
          deliverables: job.deliverables,
          acceptanceCriteria: job.acceptanceCriteria,
          revisionPolicy: job.revisionPolicy,
          required: job.skills.filter((s) => s.requirement === 'required').map((s) => s.name),
          preferred: job.skills.filter((s) => s.requirement === 'preferred').map((s) => s.name),
          tools: job.tools,
          startDate: job.startDate ?? '',
          duration: job.duration,
          workingHours: job.workingHours,
        }}
      />

      <Card>
        {message ? <Banner tone="error">{message}</Banner> : null}
        {job.state !== 'draft' ? <Button label={`View applications (${job.applicationCount})`} onPress={() => router.push(`/company/jobs/${job.id}/applicants` as never)} /> : null}
        {editable ? <Button label={job.state === 'draft' ? 'Edit and publish' : 'Edit post'} variant={job.state === 'draft' ? 'primary' : 'secondary'} onPress={() => router.push(`/company/post/${job.id}` as never)} /> : null}
        {job.state === 'open' && confirm !== 'close' ? <Button label="Close this post" variant="ghost" onPress={() => setConfirm('close')} /> : null}
        {confirm === 'close' ? (
          <>
            <Text style={styles.text}>Closing stops new applications. Existing applications stay available to you and to the applicants.</Text>
            <Button label="Yes, close this post" variant="danger" loading={busy} onPress={() => run(async () => { await closeJob(job.id); setConfirm(null); reload(); })} />
            <Button label="Keep it open" variant="ghost" onPress={() => setConfirm(null)} />
          </>
        ) : null}
        {job.state === 'draft' && confirm !== 'delete' ? <Button label="Delete draft" variant="ghost" onPress={() => setConfirm('delete')} /> : null}
        {confirm === 'delete' ? (
          <>
            <Text style={styles.text}>Delete this draft permanently?</Text>
            <Button label="Yes, delete draft" variant="danger" loading={busy} onPress={() => run(async () => { await deleteDraft(job.id); router.replace('/company/home' as never); })} />
            <Button label="Keep it" variant="ghost" onPress={() => setConfirm(null)} />
          </>
        ) : null}
        <Button label="Back to your posts" variant="ghost" onPress={() => router.replace('/company/home' as never)} />
      </Card>

      {job.state === 'open' && job.termsLocked ? <ScopeRevision job={job} reload={reload} /> : null}

      {job.revisions.length > 0 ? (
        <Card>
          <Text style={styles.title}>Scope changes recorded after people applied</Text>
          {job.revisions.map((r) => (
            <View key={r.revisionNo} style={styles.block}>
              <Text style={styles.text}>{`Change ${r.revisionNo} · ${r.at.slice(0, 10)} · ${r.reason}`}</Text>
              {Object.entries(r.changes).map(([field, c]) => (
                <Text key={field} style={styles.small}>{`${FIELD_NAME[field] ?? field}: ${show(field, c.from)} → ${show(field, c.to)}`}</Text>
              ))}
            </View>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}

/** Applicants have seen the terms, so scope changes are recorded (who, what, why) and applicants are told. */
function ScopeRevision({ job, reload }: { job: MyJob; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    deliverables: job.deliverables, acceptance: job.acceptanceCriteria, duration: job.duration, start: job.startDate ?? '', hours: job.workingHours,
    tools: job.tools.join(', '), revisions: job.revisionPolicy, deadline: isoToDeadlineDate(job.deadlineAt), reason: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);
  const set = (patch: Partial<typeof f>) => {
    setF((x) => ({ ...x, ...patch }));
    setDone(false);
  };

  const submit = async () => {
    if (busy) return;
    setError(null);
    const changes: Record<string, unknown> = {};
    if (f.deliverables.trim() !== job.deliverables) changes.deliverables = f.deliverables.trim();
    if (f.acceptance.trim() !== job.acceptanceCriteria) changes.acceptance_criteria = f.acceptance.trim() || null;
    if (f.duration.trim() !== job.duration) changes.duration_text = f.duration.trim() || null;
    if (f.hours.trim() !== job.workingHours) changes.working_hours_text = f.hours.trim() || null;
    if (f.revisions.trim() !== job.revisionPolicy) changes.revision_policy = f.revisions.trim() || null;
    if (f.start.trim() !== (job.startDate ?? '')) {
      if (f.start.trim() && !isValidDate(f.start.trim())) return setError('Enter the start date as YYYY-MM-DD.');
      changes.start_date = f.start.trim() || null;
    }
    if (parseTools(f.tools).join('|') !== job.tools.join('|')) changes.tools = parseTools(f.tools);
    if (f.deadline.trim() !== isoToDeadlineDate(job.deadlineAt)) {
      const iso = deadlineToIso(f.deadline.trim());
      if (!iso) return setError('Enter the deadline as YYYY-MM-DD.');
      changes.deadline_at = iso;
    }
    if (Object.keys(changes).length === 0) return setError('Change at least one detail first.');
    if (f.reason.trim().length < 5) return setError('Tell applicants why you are changing this (at least 5 characters).');
    setBusy(true);
    try {
      await reviseJobScope(job.id, changes, f.reason);
      if (mounted.current) {
        setDone(true);
        setOpen(false);
      }
      reload();
    } catch (e) {
      if (mounted.current) setError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <Card>
      <Text style={styles.title}>Change the scope</Text>
      <Text style={styles.small}>People have applied, so the title, description, pay, field, location and skills are locked. You can still record changes to the scope below. They are saved with your reason and applicants are told. The deadline can be extended, not shortened.</Text>
      {done ? <Banner tone="success">Change recorded. Applicants have been notified.</Banner> : null}
      {!open ? (
        <Button label="Record a scope change" variant="secondary" onPress={() => setOpen(true)} />
      ) : (
        <>
          <TextField label="Deliverables" value={f.deliverables} onChangeText={(v) => set({ deliverables: v })} multiline maxLength={4000} />
          <TextField label="Acceptance criteria" value={f.acceptance} onChangeText={(v) => set({ acceptance: v })} multiline maxLength={4000} />
          <TextField label="Tools (comma separated)" value={f.tools} onChangeText={(v) => set({ tools: v })} />
          <TextField label="Revision expectations" value={f.revisions} onChangeText={(v) => set({ revisions: v })} maxLength={500} />
          <TextField label="Expected duration" value={f.duration} onChangeText={(v) => set({ duration: v })} maxLength={120} />
          <TextField label="Working hours or time zone" value={f.hours} onChangeText={(v) => set({ hours: v })} maxLength={200} />
          <TextField label="Start date" value={f.start} onChangeText={(v) => set({ start: v })} placeholder="YYYY-MM-DD" maxLength={10} />
          <TextField label="Application deadline (can only be extended)" value={f.deadline} onChangeText={(v) => set({ deadline: v })} placeholder="YYYY-MM-DD" maxLength={10} />
          <TextField label="Why are you changing this? *" required value={f.reason} onChangeText={(v) => set({ reason: v })} maxLength={500} helper="Applicants can read this." />
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button label="Record this change" onPress={submit} loading={busy} />
          <Button label="Cancel" variant="secondary" onPress={() => setOpen(false)} />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  block: { gap: spacing.xs },
});
