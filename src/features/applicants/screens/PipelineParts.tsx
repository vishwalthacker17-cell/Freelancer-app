import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { NOTE_MAX, activateProject, addEmployerNote, deleteEmployerNote, getApplicationProject, listEmployerNotes } from '../applicantsRepository';
import { Banner, Button, Card, StatusBadge, TextField } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

const PROJECT_LABEL: Record<string, string> = {
  setup: 'Setup (not started)', active: 'Active', in_review: 'In review', revision_requested: 'Revision requested', completed: 'Completed', cancelled: 'Cancelled',
};

/** Runs one mutation at a time and reports a safe message; ignores results after unmount. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      if (mounted.current) setError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  return { busy, error, run };
}

/** Private notes: stored for this company only. The applicant never sees them and they are not part of the applicant payload. */
export function EmployerNotes({ applicationId }: { applicationId: string }) {
  const load = useAsync(() => listEmployerNotes(applicationId));
  const [draft, setDraft] = useState('');
  const { busy, error, run } = useAction();

  return (
    <Card>
      <Text style={styles.title}>Private notes</Text>
      <Text style={styles.small}>Only your company can see these notes. The applicant cannot, and they are never sent to them.</Text>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {load.status === 'error' ? <Banner tone="error">{load.error.message}</Banner> : null}
      <TextField label="Add a note" value={draft} onChangeText={setDraft} multiline maxLength={NOTE_MAX} helper={`${draft.length}/${NOTE_MAX}`} />
      <Button
        label="Save note"
        variant="secondary"
        loading={busy}
        disabled={!draft.trim()}
        onPress={() => run(async () => { await addEmployerNote(applicationId, draft); setDraft(''); load.reload(); })}
      />
      {load.status === 'loading' ? <Text style={styles.small}>Loading notes</Text> : null}
      {load.status === 'ready' && load.data.length === 0 ? <Text style={styles.small}>No notes yet.</Text> : null}
      {load.status === 'ready'
        ? load.data.map((n) => (
            <View key={n.id} style={styles.block}>
              <Text style={styles.text}>{n.body}</Text>
              <Text style={styles.small}>{n.createdAt.slice(0, 10)}</Text>
              <Button label="Delete note" variant="secondary" onPress={() => run(async () => { await deleteEmployerNote(n.id); load.reload(); })} />
            </View>
          ))
        : null}
    </Card>
  );
}

/**
 * After Hired: the linked project. Hiring already created it (once, idempotently) in Setup.
 * Activating it is a separate, confirmed step. The workroom screens themselves are a later task.
 */
export function ProjectSection({ applicationId }: { applicationId: string }) {
  const router = useRouter();
  const load = useAsync(() => getApplicationProject(applicationId));
  const [confirm, setConfirm] = useState(false);
  const { busy, error, run } = useAction();

  if (load.status === 'loading') return null;
  if (load.status === 'error') {
    return (
      <Card>
        <Text style={styles.title}>Project workroom</Text>
        <Banner tone="error">{load.error.message}</Banner>
        <Button label="Retry" variant="secondary" onPress={load.reload} />
      </Card>
    );
  }
  const project = load.data;
  return (
    <Card>
      <Text style={styles.title}>Project workroom</Text>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {project ? (
        <>
          <View style={styles.row}>
            <Text style={styles.text}>Linked project</Text>
            <StatusBadge label={PROJECT_LABEL[project.state] ?? project.state} tone={project.state === 'active' ? 'success' : 'neutral'} />
          </View>
          {project.state === 'setup' ? (
            confirm ? (
              <>
                <Text style={styles.text}>Activating the workroom tells the freelancer the project has started. Do this when scope, pay and timing are agreed.</Text>
                <Button
                  label="Confirm: activate project workroom"
                  loading={busy}
                  onPress={() => run(async () => { await activateProject(project.id); setConfirm(false); load.reload(); })}
                />
                <Button label="Not now" variant="secondary" onPress={() => setConfirm(false)} />
              </>
            ) : (
              <Button label="Activate project workroom" onPress={() => setConfirm(true)} />
            )
          ) : null}
          <Button label="Open project workroom" variant={project.state === 'setup' ? 'secondary' : 'primary'} onPress={() => router.push(`/projects/${project.id}` as never)} />
        </>
      ) : (
        <Text style={styles.small}>No project exists for this application.</Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  block: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
});
