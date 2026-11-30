import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { JobCardView, JobPreview } from './JobCardView';
import { SkillPicker } from './SkillPicker';
import { getMyJob, listRoles, publishJob, saveJobDraft } from '../jobManageRepository';
import {
  EMPTY_JOB,
  EXPERIENCE_OPTIONS,
  JOB_TYPE_OPTIONS,
  PAY_TYPE_OPTIONS,
  STEPS,
  STEP_LABEL,
  cardFromForm,
  formatPay,
  fromJob,
  parseTools,
  rupeesToPaise,
  stepOfField,
  toDraftPayload,
  validateAll,
  validateStep,
  type ExperienceLevel,
  type JobField,
  type JobForm,
  type JobType,
  type MyJob,
  type PayStructure,
  type PayType,
  type StepName,
} from '../jobModel';
import { Banner, Button, Card, ChoiceGroup, ErrorState, LoadingState, Screen, StepProgress, TextField } from '@/components';
import { PublishBlockedNotice } from '@/features/company-profile/screens/PublishBlockedNotice';
import { listIndustries, listSkills, type Industry, type Skill } from '@/features/freelancer-profile/skillsRepository';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

type Errors = Partial<Record<JobField, string>>;

/** Guided Add Post wizard (also used to edit a draft, or an open job nobody applied to). */
export function JobWizard({ jobId }: { jobId: string | null }) {
  const router = useRouter();
  const load = useAsync(async () => ({
    job: jobId ? await getMyJob(jobId) : null,
    industries: await listIndustries(),
    skills: await listSkills(),
  }));
  if (load.status === 'loading') return <LoadingState label="Loading" />;
  if (load.status === 'error') return <ErrorState kind={load.error.kind} onRetry={load.reload} />;
  const { job, industries, skills } = load.data;
  if (job && (job.state === 'closed' || job.state === 'filled' || job.termsLocked)) {
    return (
      <Screen title="This post can no longer be edited here">
        <Banner tone="info">
          {job.termsLocked && job.state === 'open'
            ? 'People have already applied, so its terms are locked. You can record a change to the scope from the post page.'
            : 'Closed and filled posts are read-only.'}
        </Banner>
        <Button label="Open the post" onPress={() => router.replace(`/company/jobs/${job.id}` as never)} />
      </Screen>
    );
  }
  return <Wizard existing={job} industries={industries} skills={skills} />;
}

function Wizard({ existing, industries, skills }: { existing: MyJob | null; industries: Industry[]; skills: Skill[] }) {
  const router = useRouter();
  const [form, setForm] = useState<JobForm>(existing ? fromJob(existing) : EMPTY_JOB);
  const [id, setId] = useState<string | null>(existing?.id ?? null);
  const [requestId] = useState(() => Crypto.randomUUID()); // a retried create returns the same draft
  const [step, setStep] = useState<StepName>('work');
  const [errors, setErrors] = useState<Errors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [server, setServer] = useState<MyJob | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const isOpenEdit = existing?.state === 'open';
  const set = (patch: Partial<JobForm>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(patch)) delete next[k as JobField];
      if ('payMin' in patch || 'payMax' in patch || 'payStructure' in patch) delete next.pay;
      if ('requiredSkillIds' in patch || 'preferredSkillIds' in patch) delete next.skills;
      return next;
    });
    setConfirming(false);
  };
  const skillName = (sid: string) => skills.find((s) => s.id === sid)?.name ?? 'Skill';

  /** Saves what is filled in and valid; returns the job id. */
  const save = async (): Promise<string> => {
    const savedId = await saveJobDraft({ jobId: id, data: toDraftPayload(form), required: form.requiredSkillIds, preferred: form.preferredSkillIds, requestId });
    if (mounted.current) setId(savedId);
    return savedId;
  };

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

  const goTo = (s: StepName) => {
    setStep(s);
    setMessage(null);
    setConfirming(false);
  };

  const next = () =>
    run(async () => {
      const found = validateStep(step, form);
      setErrors(found);
      if (Object.keys(found).length) return;
      const savedId = await save();
      const i = STEPS.indexOf(step);
      const nextStep = STEPS[i + 1];
      if (nextStep === 'preview') {
        const fresh = await getMyJob(savedId); // issues and the verification state come from the database
        if (mounted.current) setServer(fresh);
      }
      if (nextStep && mounted.current) goTo(nextStep);
    });

  const saveAndExit = () =>
    run(async () => {
      if (form.title.trim().length < 5) {
        setErrors({ title: 'Give the job a title of at least 5 characters to save a draft.' });
        setStep('work');
        return;
      }
      // A draft may be incomplete: only fields that are filled in and valid are saved.
      await save();
      router.replace('/company/home' as never);
    });

  const publish = () =>
    run(async () => {
      const savedId = await save();
      await publishJob(savedId);
      router.replace(`/company/jobs/${savedId}` as never);
    });

  const finishEdit = () =>
    run(async () => {
      const savedId = await save();
      router.replace(`/company/jobs/${savedId}` as never);
    });

  const clientIssues = Object.entries(validateAll(form)) as [JobField, string][];
  const serverIssues = (server?.issues ?? []).filter((i) => !clientIssues.some(([, m]) => m === i.message));
  const canPublish = server?.canPublish ?? false;
  const ready = clientIssues.length === 0 && serverIssues.length === 0;
  const index = STEPS.indexOf(step);

  return (
    <Screen
      title={existing ? (isOpenEdit ? 'Edit open post' : 'Edit draft') : 'Add a post'}
      subtitle="Fields marked * are required. Everything else is optional."
      width="form"
      crumbs={existing ? [{ label: 'Dashboard', href: '/company/home' }, { label: existing.title || 'Untitled job', href: (existing.state === 'draft' ? '/company/home' : `/company/jobs/${existing.id}`) as never }, { label: isOpenEdit ? 'Edit open post' : 'Edit draft' }] : undefined}
    >
      <StepProgress steps={STEPS.map((s) => STEP_LABEL[s])} current={index} />
      {isOpenEdit ? <Banner tone="warning">This post is open. Changes you save here are visible to freelancers immediately. Once someone applies, its terms lock.</Banner> : null}

      {step === 'work' && (!existing || existing.state === 'draft') ? <PublishBlockedNotice /> : null}
      {step !== 'preview' ? <Guidance step={step} /> : null}

      {step === 'work' ? (
        <Card>
          <TextField label="Job title" required value={form.title} onChangeText={(v) => set({ title: v })} maxLength={120} error={errors.title} helper="For example “Logo design for a small shop”." />
          <TextField
            label="What is the work?"
            required
            value={form.description}
            onChangeText={(v) => set({ description: v })}
            multiline
            maxLength={8000}
            helper={`${form.description.trim().length} characters (at least 50). Describe the work, not a contract.`}
            error={errors.description}
          />
        </Card>
      ) : null}

      {step === 'deliverables' ? (
        <Card>
          <TextField label="Deliverables" required value={form.deliverables} onChangeText={(v) => set({ deliverables: v })} multiline maxLength={4000} helper="What will you receive at the end?" error={errors.deliverables} />
          <TextField label="Acceptance criteria (optional)" value={form.acceptanceCriteria} onChangeText={(v) => set({ acceptanceCriteria: v })} multiline maxLength={4000} helper="How will you decide the work is done?" error={errors.acceptanceCriteria} />
          <TextField label="Required tools or software (optional)" value={form.tools} onChangeText={(v) => set({ tools: v })} helper="Separate with commas, for example Figma, Notion." error={errors.tools} />
          <TextField label="Revision expectations (optional)" value={form.revisionPolicy} onChangeText={(v) => set({ revisionPolicy: v })} maxLength={500} helper="For example “Two rounds of changes included”. Useful for project work." error={errors.revisionPolicy} />
        </Card>
      ) : null}

      {step === 'skills' ? (
        <Card>
          <ChoiceGroup<string>
            label="Industry *"
            value={form.industryId === null ? null : String(form.industryId)}
            onChange={(v) => set({ industryId: Number(v), roleId: null })}
            options={industries.map((i) => ({ value: String(i.id), label: i.name }))}
            error={errors.industryId}
          />
          {form.industryId !== null ? (
            <RolePicker key={form.industryId} industryId={form.industryId} value={form.roleId} onChange={(roleId) => set({ roleId })} error={errors.roleId} />
          ) : errors.roleId ? (
            <Text style={styles.error}>{errors.roleId}</Text>
          ) : null}
          <SkillPicker
            catalogue={skills}
            industryId={form.industryId}
            required={form.requiredSkillIds}
            preferred={form.preferredSkillIds}
            onChange={({ required, preferred }) => set({ requiredSkillIds: required, preferredSkillIds: preferred })}
            error={errors.skills}
          />
          <ChoiceGroup<ExperienceLevel> label="Experience level *" value={form.experienceLevel} onChange={(v) => set({ experienceLevel: v })} options={EXPERIENCE_OPTIONS} error={errors.experienceLevel} />
        </Card>
      ) : null}

      {step === 'pay' ? (
        <Card>
          <ChoiceGroup<JobType> label="Job type *" value={form.jobType} onChange={(v) => set({ jobType: v })} options={JOB_TYPE_OPTIONS} error={errors.jobType} />
          <ChoiceGroup<PayType> label="Pay is counted *" value={form.payType} onChange={(v) => set({ payType: v })} options={PAY_TYPE_OPTIONS} error={errors.payType} />
          <ChoiceGroup<PayStructure>
            label="Pay amount *"
            value={form.payStructure}
            onChange={(v) => set({ payStructure: v })}
            options={[
              { value: 'range', label: 'A range (lowest to highest)' },
              { value: 'fixed', label: 'A single amount' },
            ]}
          />
          <TextField label={form.payStructure === 'range' ? 'Lowest pay (₹)' : 'Pay (₹)'} required value={form.payMin} onChangeText={(v) => set({ payMin: v })} keyboardType="decimal-pad" maxLength={14} helper="In Indian rupees, for example 5000." />
          {form.payStructure === 'range' ? <TextField label="Highest pay (₹)" required value={form.payMax} onChangeText={(v) => set({ payMax: v })} keyboardType="decimal-pad" maxLength={14} /> : null}
          {errors.pay ? (
            <Text accessibilityRole="alert" style={styles.error}>
              {errors.pay}
            </Text>
          ) : null}
          <Text style={styles.small}>{`Freelancers will see: ${formatPay({ payType: form.payType, payStructure: form.payStructure, payMinPaise: rupeesToPaise(form.payMin), payMaxPaise: form.payStructure === 'range' ? rupeesToPaise(form.payMax) : null })}`}</Text>
        </Card>
      ) : null}

      {step === 'where' ? (
        <Card>
          <ChoiceGroup<'city' | 'remote'>
            label="Location *"
            value={form.location}
            onChange={(v) => set({ location: v, city: v === 'remote' ? '' : form.city })}
            options={[
              { value: 'city', label: 'In a city' },
              { value: 'remote', label: 'Remote' },
            ]}
          />
          {form.location === 'city' ? <TextField label="City" required value={form.city} onChangeText={(v) => set({ city: v })} maxLength={80} error={errors.city} /> : null}
          <TextField label="Last date to apply" required value={form.deadline} onChangeText={(v) => set({ deadline: v })} placeholder="YYYY-MM-DD" maxLength={10} helper="Applications close at the end of this day (India time)." error={errors.deadline} />
          <TextField label="Start date (optional)" value={form.startDate} onChangeText={(v) => set({ startDate: v })} placeholder="YYYY-MM-DD" maxLength={10} error={errors.startDate} />
          <TextField label="Expected duration (optional)" value={form.duration} onChangeText={(v) => set({ duration: v })} maxLength={120} helper="For example “Two weeks”." error={errors.duration} />
          <TextField label="Working hours or time zone (optional)" value={form.workingHours} onChangeText={(v) => set({ workingHours: v })} maxLength={200} error={errors.workingHours} />
          <TextField label="People you want to hire (optional)" value={form.openings} onChangeText={(v) => set({ openings: v })} keyboardType="number-pad" maxLength={3} error={errors.openings} />
        </Card>
      ) : null}

      {step === 'preview' ? (
        <>
          <Banner tone="info">This is how freelancers will see your job. Check the list card and the job page below, then publish when you are ready.</Banner>
          <JobCardView caption="In the job list" card={cardFromForm(form, existing?.companyName || server?.companyName || 'Your company', skillName)} />
          <Text accessibilityRole="header" style={styles.title}>On the job page</Text>
          <JobPreview
            data={{
              description: form.description.trim(),
              deliverables: form.deliverables.trim(),
              acceptanceCriteria: form.acceptanceCriteria.trim(),
              revisionPolicy: form.revisionPolicy.trim(),
              required: form.requiredSkillIds.map(skillName),
              preferred: form.preferredSkillIds.map(skillName),
              tools: parseTools(form.tools),
              startDate: form.startDate.trim(),
              duration: form.duration.trim(),
              workingHours: form.workingHours.trim(),
            }}
          />          {clientIssues.length + serverIssues.length > 0 ? (
            <Card>
              <Text style={styles.title}>Fix these before publishing</Text>
              {clientIssues.map(([field, msg]) => (
                <Button key={`${field}-${msg}`} label={`${msg} (go to ${STEP_LABEL[stepOfField(field)]})`} variant="secondary" onPress={() => goTo(stepOfField(field))} />
              ))}
              {serverIssues.map((i) => (
                <Text key={i.message} style={styles.error}>{i.message}</Text>
              ))}
            </Card>
          ) : null}
          {!existing || existing.state === 'draft' ? (
            canPublish ? (
              <Banner tone="success">Your company meets the verification policy for publishing in this environment.</Banner>
            ) : (
              <Card>
                <Banner tone="warning">{'You cannot publish yet: your company’s GST verification is not complete. You can still save this as a draft.'}</Banner>
                <Button label="Go to GST verification" variant="secondary" onPress={() => router.push('/company/profile/verification' as never)} />
              </Card>
            )
          ) : null}
        </>
      ) : null}

      {message ? <Banner tone="error">{message}</Banner> : null}

      {step !== 'preview' ? (
        <Button label={step === 'where' ? 'Save and preview' : 'Save and continue'} onPress={next} loading={busy} />
      ) : isOpenEdit ? (
        <Button label="Save changes" onPress={finishEdit} loading={busy} disabled={!ready} />
      ) : confirming ? (
        <Card>
          <Text style={styles.text}>This makes the job visible to freelancers and lets them apply. Once someone applies, its terms are locked (you can then only record scope changes).</Text>
          <Button label="Yes, publish this job" onPress={publish} loading={busy} />
          <Button label="Not yet" variant="ghost" onPress={() => setConfirming(false)} />
        </Card>
      ) : (
        <Button label="Publish" onPress={() => setConfirming(true)} disabled={!ready || !canPublish} />
      )}
      {index > 0 ? <Button label="Back" variant="ghost" onPress={() => goTo(STEPS[index - 1]!)} /> : null}
      {!isOpenEdit ? <Button label="Save draft and exit" variant="ghost" onPress={saveAndExit} loading={busy} /> : <Button label="Cancel" variant="ghost" onPress={() => router.replace(`/company/jobs/${existing?.id}` as never)} />}
    </Screen>
  );
}

const GUIDANCE: Record<string, { title: string; points: string[]; example?: string }> = {
  work: {
    title: 'A good job description',
    points: ['Say what needs doing and why, in plain words.', 'Mention who the work is for and how big it is.', 'Describe the work, not a contract.'],
    example: 'Example: We are launching a skincare range and need a simple logo and a one-page brand sheet. We will give feedback twice and want editable files.',
  },
  deliverables: {
    title: 'What will you receive?',
    points: ['List the files, formats and quantities.', 'Say how you will decide the work is done.'],
    example: 'Example: Logo as SVG and PNG, a one-page brand sheet as PDF, and a square social media avatar. Done when the brand sheet uses the approved colours.',
  },
  skills: {
    title: 'Choosing skills',
    points: ['Required skills are the ones the person must have; preferred ones are nice to have.', 'A few specific skills work better than a long list.'],
  },
  pay: {
    title: 'Pay and job type',
    points: ['Choose how pay is counted: per project, per hour or per month. It is always shown with this basis.', 'Amounts are the terms you offer. Enter rupees only.'],
  },
  where: {
    title: 'Location and deadline',
    points: ['Choose Remote, or name the city for an on-site job.', 'Leave enough days before the last date to read applications.'],
  },
};

function Guidance({ step }: { step: string }) {
  const g = GUIDANCE[step];
  if (!g) return null;
  return (
    <Card tone="muted">
      <Text style={styles.guideTitle}>{g.title}</Text>
      {g.points.map((p) => (
        <Text key={p} style={styles.small}>{`•  ${p}`}</Text>
      ))}
      {g.example ? <Text style={styles.example}>{g.example}</Text> : null}
    </Card>
  );
}

function RolePicker({ industryId, value, onChange, error }: { industryId: number; value: number | null; onChange: (id: number) => void; error?: string }) {
  const roles = useAsync(() => listRoles(industryId));
  if (roles.status === 'loading') return <Text style={styles.small}>Loading roles…</Text>;
  if (roles.status === 'error') return <Banner tone="error">Roles could not be loaded. Go back and try again.</Banner>;
  return (
    <ChoiceGroup<string>
      label="Role *"
      value={value === null ? null : String(value)}
      onChange={(v) => onChange(Number(v))}
      options={roles.data.map((r) => ({ value: String(r.id), label: r.name }))}
      error={error}
    />
  );
}

const styles = StyleSheet.create({
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  guideTitle: { fontSize: fontSize.label, lineHeight: lineHeight.label, fontWeight: '700', color: colors.text },
  example: { fontSize: fontSize.label, lineHeight: lineHeight.label, color: colors.text, fontStyle: 'italic' },
  error: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.danger, marginBottom: spacing.xs },
});
