import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { NOTE_MAX, blockerAction, receivesLines, validateNote, type ApplicationPreview } from '../applyModel';
import { getApplicationPreview, submitApplication } from '../applyRepository';
import { Banner, Button, Card, ErrorState, LoadingState, Screen, TextField } from '@/components';
import { countPrivatePortfolioItems } from '@/features/freelancer-profile/portfolioRepository';
import { SafetyTips } from '@/features/reports/screens/SafetyTips';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, spacing, type as t } from '@/theme/tokens';

/**
 * Apply flow: (1-4) the server checks the freelancer, the job, the PAN policy, the CV and the
 * profile and shows exactly what would be sent; (5) an optional note; (6) a final confirmation
 * that says what the company receives; (7-9) submit, status Applied (set by the server), success.
 * The server re-checks every rule at submit time, so a stale screen cannot bypass anything.
 */
export function ApplyScreen({ jobId }: { jobId: string }) {
  const load = useAsync(() => getApplicationPreview(jobId));
  // Usability test (Prompt 32): after fixing something from here (a private work sample, the CV, the profile) and coming
  // back, the old preview was still shown. Re-check when the screen is focused again (not on the first focus).
  const firstFocus = useRef(true);
  const { reload } = load;
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      reload();
    }, [reload]),
  );
  if (load.status === 'loading') return <LoadingState label="Checking your application" />;
  if (load.status === 'error') return <ErrorState kind={load.error.kind} onRetry={load.reload} />;
  return <Flow key={JSON.stringify(load.data.sent ?? null)} preview={load.data} jobId={jobId} />;
}

type Phase = 'review' | 'confirm' | 'done';

function Flow({ preview, jobId }: { preview: ApplicationPreview; jobId: string }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>('review');
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [error, setError] = useState<{ text: string; applied: boolean } | null>(null);
  const [appId, setAppId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  const sending = useRef(false);
  useEffect(() => () => void (mounted.current = false), []);
  // Usability test (Prompt 32): private ("Only me") samples were silently left out. Say how many, and where to change it.
  const [privateSamples, setPrivateSamples] = useState(0);
  useEffect(() => {
    void countPrivatePortfolioItems().then((n) => mounted.current && setPrivateSamples(n));
  }, []);

  const lines = receivesLines(preview);
  const company = preview.job.companyName;
  const back = () => (router.canGoBack() ? router.back() : router.replace(`/freelancer/jobs/${jobId}` as never));

  const review = () => {
    const problem = validateNote(note);
    setNoteError(problem);
    if (!problem) setPhase('confirm');
  };

  const submit = async () => {
    // A ref is checked synchronously, so several presses inside one render cannot send several requests (QA-006).
    if (busy || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const id = await submitApplication(jobId, note);
      if (mounted.current) {
        setAppId(id);
        setPhase('done');
      }
    } catch (e) {
      const err = toAppError(e);
      if (mounted.current) {
        setError({ text: err.message, applied: err.code === 'already_applied' });
        setPhase('review');
      }
    } finally {
      sending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  if (phase === 'done') {
    return (
      <Screen title="Application sent" width="form" crumbs={[{ label: 'Dashboard', href: '/freelancer/home' }, { label: 'Applications', href: '/freelancer/offers' }, { label: 'Application sent' }]}>
        <Banner tone="success">{`Your application for “${preview.job.title}” was sent to ${company}. Its status is Applied.`}</Banner>
        <Card>
          <Text style={styles.text}>You can follow it under Applications. The company will mark it Viewed when they open it.</Text>
          <Button label="See it in Applications" onPress={() => router.replace((appId ? `/freelancer/offers/${appId}` : '/freelancer/offers') as never)} />
          <Button label="Back to jobs" variant="ghost" onPress={() => router.replace('/freelancer/home' as never)} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen title="Apply" subtitle={`${preview.job.title} · ${company}`} width="form" crumbs={[{ label: 'Dashboard', href: '/freelancer/home' }, { label: preview.job.title, href: `/freelancer/jobs/${jobId}` as never }, { label: 'Apply' }]}>
      <SafetyTips compact />
      {error ? (
        <Card>
          <Banner tone="error">{error.text}</Banner>
          {error.applied ? <Button label="Open Applications" variant="secondary" onPress={() => router.replace('/freelancer/offers' as never)} /> : null}
        </Card>
      ) : null}

      {preview.blockers.length > 0 ? (
        <Card>
          <Text style={styles.title}>You cannot apply yet</Text>
          {preview.blockers.map((b) => {
            const action = blockerAction(b.code);
            return (
              <View key={b.code} style={styles.block}>
                <Banner tone="warning">{b.message}</Banner>
                {action ? <Button label={action.label} variant="secondary" onPress={() => router.push(action.route as never)} /> : null}
                {b.code === 'already_applied' ? <Button label="Open Applications" variant="secondary" onPress={() => router.replace('/freelancer/offers' as never)} /> : null}
              </View>
            );
          })}
          {preview.verification.required && !preview.verification.satisfied ? (
            <Text style={styles.small}>{'This is the marketplace’s verification policy; it cannot be skipped from here.'}</Text>
          ) : null}
        </Card>
      ) : null}

      {preview.sent ? (
        <Card>
          <Text style={styles.title}>What {company} will receive</Text>
          {lines.receives.map((l) => (
            <Text key={l} style={styles.text}>{`✓  ${l}`}</Text>
          ))}
          <Text style={styles.sub}>What it will not receive</Text>
          {lines.never.map((l) => (
            <Text key={l} style={styles.never}>{`✕  ${l}`}</Text>
          ))}
          {privateSamples > 0 ? (
            <View style={styles.block}>
              <Banner tone="info">{`${privateSamples} of your work samples ${privateSamples === 1 ? 'is' : 'are'} set to “Only me” and will not be sent. To include ${privateSamples === 1 ? 'it' : 'them'}, change “Who can see this project” to “Companies I apply to”.`}</Banner>
              <Button label="Review my work samples" variant="secondary" onPress={() => router.push('/freelancer/accounts/portfolio' as never)} />
            </View>
          ) : null}
          <Text style={styles.small}>This is a copy taken when you apply. Later changes to your profile or CV do not change an application you already sent.</Text>
          <View style={styles.row}>
            <Button label="Edit profile" variant="ghost" onPress={() => router.push('/freelancer/accounts/profile' as never)} />
            <Button label="Change CV" variant="ghost" onPress={() => router.push('/freelancer/accounts/profile/cv' as never)} />
          </View>
        </Card>
      ) : null}

      {preview.eligible && phase === 'review' ? (
        <Card>
          <TextField
            label="Note to the company (optional)"
            value={note}
            onChangeText={(v) => {
              setNote(v);
              setNoteError(null);
            }}
            multiline
            maxLength={NOTE_MAX}
            helper={`${note.trim().length}/${NOTE_MAX}. A short message to go with your application.`}
            error={noteError ?? undefined}
          />
          <Button label="Review and apply" onPress={review} />
        </Card>
      ) : null}

      {preview.eligible && phase === 'confirm' ? (
        <Card>
          <Text style={styles.title}>Confirm your application</Text>
          <Text style={styles.text}>{`${company} will receive the professional information and CV listed above for “${preview.job.title}”. You can only apply to a job once.`}</Text>
          {note.trim() ? <Text style={styles.small}>{`Your note: ${note.trim()}`}</Text> : null}
          <Button label="Yes, send my application" onPress={submit} loading={busy} />
          <Button label="Go back" variant="secondary" onPress={() => setPhase('review')} />
        </Card>
      ) : null}

      <Button label="Back to the job" variant="secondary" onPress={back} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text },
  sub: { fontSize: t.bodyStrong.size, lineHeight: t.bodyStrong.line, fontWeight: '700', color: colors.text, marginTop: spacing.sm },
  text: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.text },
  never: { fontSize: t.label.size, lineHeight: t.label.line, color: colors.textMuted },
  small: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
  row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  block: { gap: spacing.sm },
});
