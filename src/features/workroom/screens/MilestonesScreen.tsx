import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { WorkroomData, Section, shortDate, useAction, wr } from './WorkroomParts';
import { createMilestone, deleteMilestone, listMilestones, setMilestoneStatus, updateMilestone } from '../workroomRepository';
import {
  EMPTY_MILESTONE, MILESTONE_AMOUNT_NOTICE, MILESTONE_STATUS_LABEL, milestoneNext, rupeesText, validateMilestone,
  type Milestone, type MilestoneDraft, type MilestoneStatus, type Overview,
} from '../workroomModel';
import { Banner, Button, Card, EmptyState, Icon, ProgressBar, StatusBadge, TextField } from '@/components';
import { colors, spacing } from '@/theme/tokens';
import type { StatusTone } from '@/components/StatusBadge';

const TONE: Record<MilestoneStatus, StatusTone> = { not_started: 'neutral', in_progress: 'info', submitted: 'warning', approved: 'success', revision_requested: 'danger' };
const MOVE_LABEL: Record<MilestoneStatus, string> = {
  not_started: 'Reset', in_progress: 'Start work', submitted: 'Mark as submitted', approved: 'Approve', revision_requested: 'Request changes',
};

export function MilestonesScreen({ projectId }: { projectId: string }) {
  const [adding, setAdding] = useState(false);
  return (
    <WorkroomData projectId={projectId} title="Milestones" loader={listMilestones}>
      {({ o, data, reload }) => (
        <>
          <Banner tone="info">{MILESTONE_AMOUNT_NOTICE}</Banner>
          {o.viewer.canManage ? (
            adding ? (
              <MilestoneForm title="New milestone" projectId={projectId} initial={EMPTY_MILESTONE} submitLabel="Add milestone" onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />
            ) : (
              <Button label="Add a milestone" onPress={() => setAdding(true)} />
            )
          ) : null}
          {data.length === 0 ? <EmptyState title="No milestones yet" message={o.viewer.role === 'company' ? 'Add one to mark an agreed checkpoint.' : 'Checkpoints the company adds will appear here.'} /> : (
            <View accessibilityLabel="Milestone timeline">
              {data.map((m, i) => (
                <View key={m.id} style={tl.item}>
                  <View style={tl.rail}>
                    <View style={[tl.dot, m.status === 'approved' && tl.dotDone, m.overdue && m.status !== 'approved' && tl.dotLate]}>
                      {m.status === 'approved' ? <Icon name="check" size={12} color={colors.onAccent} /> : null}
                    </View>
                    {i < data.length - 1 ? <View style={tl.line} /> : null}
                  </View>
                  <View style={tl.body}><MilestoneCard m={m} o={o} projectId={projectId} onChanged={reload} /></View>
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </WorkroomData>
  );
}

function MilestoneForm({ title, projectId, initial, submitLabel, milestoneId, onCancel, onSaved }: {
  title: string; projectId: string; initial: MilestoneDraft; submitLabel: string; milestoneId?: string; onCancel: () => void; onSaved: () => void;
}) {
  const [d, setD] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, error, run } = useAction();
  const set = (p: Partial<MilestoneDraft>) => setD((x) => ({ ...x, ...p }));
  const submit = async () => {
    const e = validateMilestone(d);
    setErrors(e);
    if (Object.keys(e).length) return;
    if (await run(() => (milestoneId ? updateMilestone(milestoneId, d) : createMilestone(projectId, d)))) onSaved();
  };
  return (
    <Section title={title}>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <TextField label="Name" required value={d.title} onChangeText={(v) => set({ title: v })} maxLength={160} error={errors.title} />
      <TextField label="Expected output" value={d.expectedOutput} onChangeText={(v) => set({ expectedOutput: v })} multiline maxLength={2000} error={errors.expectedOutput} />
      <TextField label="Due date (YYYY-MM-DD)" value={d.dueDate} onChangeText={(v) => set({ dueDate: v })} maxLength={10} placeholder="2026-12-31" error={errors.dueDate} />
      <TextField label="Agreed amount in rupees (optional)" value={d.amountRupees} onChangeText={(v) => set({ amountRupees: v })} keyboardType="decimal-pad" maxLength={14} error={errors.amountRupees} helper={MILESTONE_AMOUNT_NOTICE} />
      <TextField label="Reference or note on the terms (optional)" value={d.termsNote} onChangeText={(v) => set({ termsNote: v })} maxLength={500} error={errors.termsNote} />
      <View style={wr.row}>
        <Button label={submitLabel} loading={busy} onPress={submit} />
        <Button label="Cancel" variant="ghost" onPress={onCancel} />
      </View>
    </Section>
  );
}

function MilestoneCard({ m, o, projectId, onChanged }: { m: Milestone; o: Overview; projectId: string; onChanged: () => void }) {
  const { busy, error, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (editing) {
    return (
      <MilestoneForm
        title="Edit milestone" projectId={projectId} milestoneId={m.id} submitLabel="Save changes" onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); onChanged(); }}
        initial={{ title: m.title, expectedOutput: m.expectedOutput, dueDate: m.dueDate ?? '', amountRupees: m.amountPaise !== null ? String(m.amountPaise / 100) : '', termsNote: m.termsNote }}
      />
    );
  }
  const moves = o.viewer.writable ? milestoneNext(o.viewer.role, m.status) : [];
  return (
    <Card>
      <View style={wr.row}>
        <Text style={[wr.bold, { flexGrow: 1, flexShrink: 1 }]}>{m.title}</Text>
        <StatusBadge label={MILESTONE_STATUS_LABEL[m.status]} tone={TONE[m.status]} />
      </View>
      <Text style={wr.small}>{`Due: ${shortDate(m.dueDate)}${m.overdue ? ' (overdue)' : ''} · Tasks done: ${m.tasksDone} of ${m.tasksTotal}`}</Text>
      <ProgressBar done={m.tasksDone} total={m.tasksTotal} label={`${m.tasksDone} of ${m.tasksTotal} tasks done`} />
      {m.expectedOutput ? <Text style={wr.text}>{`Expected output: ${m.expectedOutput}`}</Text> : null}
      {m.amountPaise !== null ? <Text style={wr.text}>{`Agreed amount (term only, not a payment): ${rupeesText(m.amountPaise)}${m.termsNote ? ` · ${m.termsNote}` : ''}`}</Text> : m.termsNote ? <Text style={wr.small}>{m.termsNote}</Text> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <View style={wr.row}>
        {moves.map((s) => (
          <Button key={s} label={MOVE_LABEL[s]} accessibilityLabel={`${MOVE_LABEL[s]}: ${m.title}`} variant={s === 'approved' || s === 'in_progress' || s === 'submitted' ? 'primary' : 'secondary'} loading={busy} onPress={() => run(async () => { await setMilestoneStatus(m.id, s); onChanged(); })} />
        ))}
        {o.viewer.canManage && m.status !== 'approved' ? <Button label="Edit" variant="ghost" accessibilityLabel={`Edit ${m.title}`} onPress={() => setEditing(true)} /> : null}
        {o.viewer.canManage && m.status !== 'approved' ? (
          confirmDelete ? (
            <>
              <Button label="Confirm: delete milestone" variant="danger" loading={busy} onPress={() => run(async () => { await deleteMilestone(m.id); onChanged(); })} />
              <Button label="Keep" variant="ghost" onPress={() => setConfirmDelete(false)} />
            </>
          ) : (
            <Button label="Delete" variant="ghost" accessibilityLabel={`Delete ${m.title}`} onPress={() => setConfirmDelete(true)} />
          )
        ) : null}
      </View>
    </Card>
  );
}

const tl = StyleSheet.create({
  item: { flexDirection: 'row', gap: spacing.md },
  rail: { width: 24, alignItems: 'center', paddingTop: spacing.lg },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.accent, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: colors.success, borderColor: colors.success },
  dotLate: { borderColor: colors.danger },
  line: { flex: 1, width: 2, backgroundColor: colors.border, marginTop: 4 },
  body: { flex: 1, minWidth: 0, paddingBottom: spacing.md },
});
