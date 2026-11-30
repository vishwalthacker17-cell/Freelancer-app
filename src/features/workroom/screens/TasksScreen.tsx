import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FileUploader } from './FilesScreen';
import { MessageThread } from './MessageThread';
import { WorkroomData, Section, shortDate, useAction, wr } from './WorkroomParts';
import { createTask, deleteTask, listMilestones, listTasks, setTaskStatus, updateTask } from '../workroomRepository';
import {
  EMPTY_TASK, PRIORITIES, PRIORITY_LABEL, TASK_NEXT, TASK_STATUSES, TASK_STATUS_LABEL, validateTask,
  type Milestone, type Overview, type Task, type TaskDraft, type TaskPriority, type TaskStatus,
} from '../workroomModel';
import { Banner, Button, Card, ChoiceGroup, EmptyState, Icon, ProgressBar, SegmentTabs, StatusBadge, Tag, TextField } from '@/components';
import { colors, spacing } from '@/theme/tokens';
import type { StatusTone } from '@/components/StatusBadge';

const TONE: Record<TaskStatus, StatusTone> = { todo: 'neutral', in_progress: 'info', in_review: 'warning', done: 'success' };

export function TasksScreen({ projectId }: { projectId: string }) {
  const [filter, setFilter] = useState<TaskStatus | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <WorkroomData projectId={projectId} title="Tasks" loader={async (id) => ({ tasks: await listTasks(id), milestones: await listMilestones(id) })}>
      {({ o, data, reload }) => {
        const counts = Object.fromEntries(TASK_STATUSES.map((s) => [s, data.tasks.filter((t) => t.status === s).length])) as Record<TaskStatus, number>;
        const shown = filter ? data.tasks.filter((t) => t.status === filter) : data.tasks;
        return (
          <>
            {o.viewer.canManage ? (
              adding ? (
                <TaskForm title="New task" projectId={projectId} o={o} milestones={data.milestones} initial={EMPTY_TASK} submitLabel="Add task" onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />
              ) : (
                <Button label="Add a task" onPress={() => setAdding(true)} />
              )
            ) : null}
            <ProgressBar done={counts.done} total={data.tasks.length} label={`${counts.done} of ${data.tasks.length} ${data.tasks.length === 1 ? 'task' : 'tasks'} done`} />
            <SegmentTabs
              accessibilityLabel="Filter tasks by status"
              value={filter ?? 'all'}
              onChange={(k) => setFilter(k === 'all' ? null : (k as TaskStatus))}
              options={[{ key: 'all', label: `All (${data.tasks.length})` }, ...TASK_STATUSES.map((s) => ({ key: s, label: `${TASK_STATUS_LABEL[s]} (${counts[s]})` }))]}
            />
            {shown.length === 0 ? (
              <EmptyState title={data.tasks.length === 0 ? 'No tasks yet' : 'Nothing here'} message={data.tasks.length === 0 ? (o.viewer.role === 'company' ? 'Add the first task to start the work.' : 'Tasks assigned to you will appear here.') : 'No tasks with this status.'} />
            ) : (
              shown.map((t) => <TaskCard key={t.id} t={t} o={o} projectId={projectId} milestones={data.milestones} onChanged={reload} />)
            )}
          </>
        );
      }}
    </WorkroomData>
  );
}

function TaskForm({ title, projectId, o, milestones, initial, submitLabel, onCancel, onSaved, taskId }: {
  title: string; projectId: string; o: Overview; milestones: Milestone[]; initial: TaskDraft; submitLabel: string; taskId?: string; onCancel: () => void; onSaved: () => void;
}) {
  const [d, setD] = useState<TaskDraft>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, error, run } = useAction();
  const set = (patch: Partial<TaskDraft>) => setD((x) => ({ ...x, ...patch }));
  const submit = async () => {
    const e = validateTask(d);
    setErrors(e);
    if (Object.keys(e).length) return;
    if (await run(() => (taskId ? updateTask(taskId, d) : createTask(projectId, d)))) onSaved();
  };
  return (
    <Section title={title}>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <TextField label="Title" required value={d.title} onChangeText={(v) => set({ title: v })} maxLength={160} error={errors.title} />
      <TextField label="Description" value={d.description} onChangeText={(v) => set({ description: v })} multiline maxLength={4000} error={errors.description} />
      <TextField label="Due date (YYYY-MM-DD)" value={d.dueDate} onChangeText={(v) => set({ dueDate: v })} maxLength={10} placeholder="2026-12-31" error={errors.dueDate} />
      <ChoiceGroup<TaskPriority> label="Priority" value={d.priority} onChange={(v) => set({ priority: v })} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))} />
      <ChoiceGroup<string>
        label="Assignee"
        value={d.assigneeId}
        onChange={(v) => set({ assigneeId: v })}
        options={[
          { value: '', label: 'Unassigned' },
          { value: o.parties.freelancerUserId, label: `${o.parties.freelancer} (freelancer)` },
          { value: o.parties.companyUserId, label: `${o.parties.company} (company)` },
        ]}
      />
      {milestones.length ? (
        <ChoiceGroup<string> label="Related milestone (optional)" value={d.milestoneId} onChange={(v) => set({ milestoneId: v })} options={[{ value: '', label: 'None' }, ...milestones.map((m) => ({ value: m.id, label: m.title }))]} />
      ) : null}
      <View style={wr.row}>
        <Button label={submitLabel} loading={busy} onPress={submit} />
        <Button label="Cancel" variant="ghost" onPress={onCancel} />
      </View>
    </Section>
  );
}

function TaskCard({ t, o, projectId, milestones, onChanged }: { t: Task; o: Overview; projectId: string; milestones: Milestone[]; onChanged: () => void }) {
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const canMove = o.viewer.writable && (o.viewer.role === 'company' || t.assignee?.isMe === true);
  const draft: TaskDraft = { title: t.title, description: t.description, dueDate: t.dueDate ?? '', priority: t.priority, assigneeId: t.assignee?.id ?? '', milestoneId: t.milestone?.id ?? '' };

  if (editing) {
    return <TaskForm title="Edit task" taskId={t.id} projectId={projectId} o={o} milestones={milestones} initial={draft} submitLabel="Save changes" onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); onChanged(); }} />;
  }
  return (
    <Card>
      <View style={ts.head}>
        <View style={[ts.check, t.status === 'done' && ts.checkDone, t.status === 'in_progress' && ts.checkProgress]}>
          {t.status === 'done' ? <Icon name="check" size={14} color={colors.onAccent} /> : null}
        </View>
        <Text style={[wr.bold, ts.title, t.status === 'done' && ts.titleDone]}>{t.title}</Text>
        <StatusBadge label={TASK_STATUS_LABEL[t.status]} tone={TONE[t.status]} />
      </View>
      <View style={ts.meta}>
        <Tag label={`Priority: ${PRIORITY_LABEL[t.priority]}`} tone={t.priority === 'high' ? 'coral' : t.priority === 'low' ? 'neutral' : 'gold'} />
        <Tag label={`Due: ${shortDate(t.dueDate)}${t.overdue ? ' (overdue)' : ''}`} icon="calendar" tone={t.overdue ? 'coral' : 'neutral'} />
        <Tag label={`Assignee: ${t.assignee ? (t.assignee.isMe ? 'You' : t.assignee.name) : 'Unassigned'}`} icon="account" />
        {t.milestone ? <Tag label={`Milestone: ${t.milestone.title}`} icon="milestones" tone="accent" /> : null}
      </View>
      {t.description ? <Text style={wr.text}>{t.description}</Text> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <View style={wr.row}>
        {canMove ? TASK_NEXT[t.status].map((s) => (
          <Button key={s} label={`Move to ${TASK_STATUS_LABEL[s]}`} variant="secondary" loading={busy} onPress={() => run(async () => { await setTaskStatus(t.id, s); onChanged(); })} />
        )) : null}
        <Button label={open ? 'Hide details' : `Details (${t.commentCount} comments, ${t.fileCount} files)`} variant="ghost" accessibilityLabel={`Details for ${t.title}`} onPress={() => setOpen((v) => !v)} />
        {o.viewer.canManage ? <Button label="Edit" variant="ghost" accessibilityLabel={`Edit ${t.title}`} onPress={() => setEditing(true)} /> : null}
        {o.viewer.canManage ? (
          confirmDelete ? (
            <>
              <Button label="Confirm: delete task" variant="danger" loading={busy} onPress={() => run(async () => { await deleteTask(t.id); onChanged(); })} />
              <Button label="Keep" variant="ghost" onPress={() => setConfirmDelete(false)} />
            </>
          ) : (
            <Button label="Delete" variant="ghost" accessibilityLabel={`Delete ${t.title}`} onPress={() => setConfirmDelete(true)} />
          )
        ) : null}
      </View>
      {open ? <TaskDetails t={t} o={o} projectId={projectId} onChanged={onChanged} /> : null}
    </Card>
  );
}

function TaskDetails({ t, o, projectId, onChanged }: { t: Task; o: Overview; projectId: string; onChanged: () => void }) {
  return (
    <View style={wr.block}>
      <Text style={wr.bold}>Comments</Text>
      <MessageThread projectId={projectId} scope={{ taskId: t.id }} writable={o.viewer.writable} />
      {o.viewer.writable ? (
        <>
          <Text style={wr.bold}>Attach a file to this task</Text>
          <FileUploader projectId={projectId} taskId={t.id} label="Attach a file" onDone={onChanged} />
        </>
      ) : null}
      <Text style={wr.small}>Attached files are listed under Files.</Text>
    </View>
  );
}
const ts = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  check: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  checkDone: { backgroundColor: colors.success, borderColor: colors.success },
  checkProgress: { borderColor: colors.accent },
  title: { flexGrow: 1, flexShrink: 1 },
  titleDone: { color: colors.textMuted },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
});
