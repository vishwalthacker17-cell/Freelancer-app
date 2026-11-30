import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { VisibilityField, useMountedRef } from './ProfileParts';
import { StepError, StepFrame, StepLoading, type StepProps } from './StepFrame';
import {
  addExperience,
  deleteExperience,
  listExperience,
  reorderExperience,
  setExperienceArchived,
  updateExperience,
  type ExperienceEntry,
} from '../experienceRepository';
import { getDetails, markNoExperience } from '../profileRepository';
import { VISIBILITY_LABEL, validateExperience, type Errors, type ExperienceField, type ExperienceInput } from '../validation';
import { Banner, Button, Card, Checkbox, TextField } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

const EMPTY: ExperienceInput = { title: '', organisation: '', start: '', end: '', isCurrent: false, description: '', responsibilities: '', outcomes: '', visibility: 'application_only' };

/**
 * Work experience. Used in onboarding and as a profile section: add, edit, reorder,
 * archive (hide without losing) and delete (with confirmation). A generic client
 * label is welcome so nobody has to expose confidential client names.
 */
export function ExperienceStep({ mode, onDone, onBack }: StepProps) {
  const load = useAsync(async () => ({ entries: await listExperience({ includeArchived: true }), details: await getDetails() }));
  const [form, setForm] = useState<ExperienceInput | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors<ExperienceField>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const mounted = useMountedRef();

  if (load.status === 'loading') return <StepLoading />;
  if (load.status === 'error') return <StepError error={load.error} onRetry={load.reload} />;
  const all = load.data.entries;
  const active = all.filter((e) => !e.archived);
  const archived = all.filter((e) => e.archived);
  const canContinue = active.length > 0 || load.data.details.hasExperienceNote;

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setFormError(null);
    try {
      await fn();
    } catch (e) {
      setFormError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      if (!form) return;
      const found = validateExperience(form);
      setErrors(found);
      if (Object.keys(found).length > 0) return;
      if (editingId) await updateExperience(editingId, form);
      else await addExperience(form);
      setForm(null);
      setEditingId(null);
      load.reload();
    });

  const edit = (e: ExperienceEntry) => {
    setEditingId(e.id);
    setErrors({});
    setForm({
      title: e.title,
      organisation: e.organisation,
      start: e.start,
      end: e.end,
      isCurrent: e.isCurrent,
      description: e.description,
      responsibilities: e.responsibilities,
      outcomes: e.outcomes,
      visibility: e.visibility,
    });
  };

  const move = (id: string, delta: -1 | 1) =>
    run(async () => {
      const ids = active.map((e) => e.id);
      const i = ids.indexOf(id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j]!, ids[i]!];
      await reorderExperience(ids);
      load.reload();
    });

  const set = (patch: Partial<ExperienceInput>) => setForm((f) => (f ? { ...f, ...patch } : f));

  const card = (e: ExperienceEntry, index: number) => (
    <Card key={e.id}>
      <Text style={styles.title}>{e.title}</Text>
      <Text style={styles.small}>
        {e.organisation ? `${e.organisation} · ` : ''}
        {e.start} to {e.isCurrent ? 'present' : e.end} · Visible to: {VISIBILITY_LABEL[e.visibility]}
      </Text>
      {e.description ? <Text style={styles.text}>{e.description}</Text> : null}
      {e.responsibilities ? <Text style={styles.text}>{`Responsibilities: ${e.responsibilities}`}</Text> : null}
      {e.outcomes ? <Text style={styles.text}>{`Outcomes: ${e.outcomes}`}</Text> : null}
      {confirmDelete === e.id ? (
        <View style={styles.row}>
          <Text style={styles.text}>Delete this entry permanently?</Text>
          <Button
            label="Yes, delete"
            variant="danger"
            onPress={() =>
              run(async () => {
                await deleteExperience(e.id);
                setConfirmDelete(null);
                load.reload();
              })
            }
          />
          <Button label="Keep" variant="secondary" onPress={() => setConfirmDelete(null)} />
        </View>
      ) : (
        <View style={styles.row}>
          <Button label="Edit" variant="secondary" onPress={() => edit(e)} />
          {!e.archived && index > 0 ? <Button label="Move up" variant="secondary" onPress={() => move(e.id, -1)} /> : null}
          {!e.archived && index < active.length - 1 ? <Button label="Move down" variant="secondary" onPress={() => move(e.id, 1)} /> : null}
          <Button
            label={e.archived ? 'Restore' : 'Archive'}
            variant="secondary"
            onPress={() =>
              run(async () => {
                await setExperienceArchived(e.id, !e.archived);
                load.reload();
              })
            }
          />
          <Button label="Delete" variant="secondary" onPress={() => setConfirmDelete(e.id)} />
        </View>
      )}
    </Card>
  );

  return (
    <StepFrame step="experience" mode={mode} subtitle="Past and present work or projects. Add as many as you like." onBack={onBack}>
      {active.map((e, i) => card(e, i))}

      {form ? (
        <Card>
          <Text style={styles.title}>{editingId ? 'Edit entry' : 'Add work or a project'}</Text>
          <TextField label="Role or project title" required value={form.title} onChangeText={(v) => set({ title: v })} maxLength={120} error={errors.title} />
          <TextField
            label="Organisation or client (optional)"
            value={form.organisation}
            onChangeText={(v) => set({ organisation: v })}
            maxLength={120}
            helper="You can use a generic label such as “A fintech startup” if the client is confidential."
            error={errors.organisation}
          />
          <TextField label="Start month" required value={form.start} onChangeText={(v) => set({ start: v })} placeholder="YYYY-MM" maxLength={7} error={errors.start} />
          <Checkbox label="I currently do this" checked={form.isCurrent} onChange={(v) => set({ isCurrent: v, end: v ? '' : form.end })} />
          {!form.isCurrent ? <TextField label="End month" required value={form.end} onChangeText={(v) => set({ end: v })} placeholder="YYYY-MM" maxLength={7} error={errors.end} /> : null}
          <TextField label="Short description (optional)" value={form.description} onChangeText={(v) => set({ description: v })} multiline maxLength={2000} error={errors.description} />
          <TextField label="Responsibilities (optional)" value={form.responsibilities ?? ''} onChangeText={(v) => set({ responsibilities: v })} multiline maxLength={2000} error={errors.responsibilities} />
          <TextField
            label="Outcomes (optional)"
            value={form.outcomes ?? ''}
            onChangeText={(v) => set({ outcomes: v })}
            multiline
            maxLength={2000}
            helper="Only include results you can stand behind. Please do not invent numbers."
            error={errors.outcomes}
          />
          <VisibilityField label="Who can see this entry" value={form.visibility ?? 'application_only'} onChange={(visibility) => set({ visibility })} />
          {formError ? <Banner tone="error">{formError}</Banner> : null}
          <Button label="Save entry" onPress={save} loading={busy} />
          <Button label="Cancel" variant="secondary" onPress={() => { setForm(null); setEditingId(null); setFormError(null); }} />
        </Card>
      ) : (
        <Button label={active.length ? 'Add another' : 'Add work or a project'} variant="secondary" onPress={() => { setForm(EMPTY); setErrors({}); setEditingId(null); }} />
      )}

      {active.length === 0 && !load.data.details.hasExperienceNote ? (
        <Card>
          <Text style={styles.text}>No work history yet? That is fine: you can continue and add projects and portfolio work later.</Text>
          <Button
            label="I have no work experience yet"
            variant="secondary"
            onPress={() => run(async () => { await markNoExperience(); load.reload(); })}
          />
        </Card>
      ) : null}
      {/* Usability test (Prompt 32): after choosing "no work experience yet" the option simply vanished; confirm the choice. */}
      {active.length === 0 && load.data.details.hasExperienceNote ? (
        <Banner tone="success">Noted: you have no work experience yet. You can continue, and add work or projects at any time from Accounts.</Banner>
      ) : null}

      {archived.length > 0 ? (
        <View style={styles.block}>
          <Text style={styles.title}>Archived (hidden from your profile)</Text>
          {archived.map((e, i) => card(e, i))}
        </View>
      ) : null}

      {formError && !form ? <Banner tone="error">{formError}</Banner> : null}
      <Button label={mode === 'onboarding' ? 'Continue' : 'Done'} onPress={() => run(async () => { await onDone(); })} disabled={!canContinue || form !== null} loading={busy && !form} />
      {!canContinue ? <Text style={styles.small}>Add at least one entry, or choose “I have no work experience yet”.</Text> : null}
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', alignItems: 'center' },
  block: { gap: spacing.md },
});
