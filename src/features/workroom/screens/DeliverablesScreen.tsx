import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Text, View } from 'react-native';

import { colors } from '@/theme/tokens';

import { FileUploader } from './FilesScreen';
import { MessageThread } from './MessageThread';
import { WorkroomData, Section, shortDate, useAction, wr } from './WorkroomParts';
import {
  createDeliverable, getFileUrl, listDeliverables, listMilestones, listTasks, submitDeliverableFile, submitDeliverableLink, updateDeliverable,
} from '../workroomRepository';
import {
  ALLOWED_LINKS_TEXT, DELIVERABLE_APPROVAL_NOTICE, DELIVERABLE_STATE_LABEL, EMPTY_DELIVERABLE, describeChange, formatSize, isAllowedLink, latestChangeRequest, validateDeliverable,
  type Deliverable, type DeliverableDraft, type DeliverableState, type DeliverableVersion, type Milestone, type Overview, type Task,
} from '../workroomModel';
import { Banner, Button, Card, ChoiceGroup, EmptyState, SegmentTabs, StatusBadge, TextField } from '@/components';
import type { StatusTone } from '@/components/StatusBadge';

export const TONE: Record<DeliverableState, StatusTone> = { awaiting_submission: 'neutral', submitted: 'warning', changes_requested: 'danger', approved: 'success' };

type Data = { deliverables: Deliverable[]; milestones: Milestone[]; tasks: Task[] };

export function DeliverablesScreen({ projectId }: { projectId: string }) {
  const [adding, setAdding] = useState(false);
  return (
    <WorkroomData
      projectId={projectId}
      title="Deliverables"
      loader={async (id): Promise<Data> => {
        const [deliverables, milestones, tasks] = await Promise.all([listDeliverables(id), listMilestones(id), listTasks(id)]);
        return { deliverables, milestones, tasks };
      }}
    >
      {({ o, data, reload }) => (
        <>
          <Banner tone="info">{DELIVERABLE_APPROVAL_NOTICE}</Banner>
          <Text style={wr.small}>The original agreed scope stays on the Overview page. If a deliverable changes later, the change, the reason and who made it are recorded below.</Text>
          {o.viewer.canManage ? (
            adding ? (
              <DeliverableForm title="New deliverable" projectId={projectId} milestones={data.milestones} tasks={data.tasks} initial={EMPTY_DELIVERABLE} submitLabel="Add deliverable" onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />
            ) : (
              <Button label="Define a deliverable" onPress={() => setAdding(true)} />
            )
          ) : null}
          {data.deliverables.length === 0 ? (
            <EmptyState title="No deliverables yet" message={o.viewer.role === 'company' ? 'Define what the freelancer should hand over.' : 'When the company defines a deliverable you can submit your work for it here.'} />
          ) : (
            data.deliverables.map((d) => <DeliverableCard key={d.id} d={d} o={o} data={data} projectId={projectId} onChanged={reload} />)
          )}
        </>
      )}
    </WorkroomData>
  );
}

function DeliverableForm({ title, projectId, milestones, tasks, initial, submitLabel, deliverableId, onCancel, onSaved }: {
  title: string; projectId: string; milestones: Milestone[]; tasks: Task[]; initial: DeliverableDraft; submitLabel: string; deliverableId?: string; onCancel: () => void; onSaved: () => void;
}) {
  const [d, setD] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, error, run } = useAction();
  const set = (p: Partial<DeliverableDraft>) => setD((x) => ({ ...x, ...p }));
  const editing = !!deliverableId;
  const submit = async () => {
    const e = validateDeliverable(d, editing);
    setErrors(e);
    if (Object.keys(e).length) return;
    if (await run(() => (deliverableId ? updateDeliverable(deliverableId, d) : createDeliverable(projectId, d)))) onSaved();
  };
  return (
    <Section title={title}>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <TextField label="Title" required value={d.title} onChangeText={(v) => set({ title: v })} maxLength={160} error={errors.title} />
      <TextField label="Description" value={d.description} onChangeText={(v) => set({ description: v })} multiline maxLength={4000} error={errors.description} />
      <TextField label="Expected format" value={d.expectedFormat} onChangeText={(v) => set({ expectedFormat: v })} maxLength={500} placeholder="For example a PDF, or a Figma link" error={errors.expectedFormat} />
      <TextField label="Acceptance criteria" value={d.acceptance} onChangeText={(v) => set({ acceptance: v })} multiline maxLength={4000} error={errors.acceptance} />
      <TextField label="Due date (YYYY-MM-DD, optional)" value={d.dueDate} onChangeText={(v) => set({ dueDate: v })} maxLength={10} error={errors.dueDate} />
      {milestones.length ? <ChoiceGroup<string> label="Attach to a milestone (optional)" value={d.milestoneId} onChange={(v) => set({ milestoneId: v })} options={[{ value: '', label: 'Project scope (no milestone)' }, ...milestones.map((m) => ({ value: m.id, label: m.title }))]} /> : null}
      {tasks.length ? <ChoiceGroup<string> label="Attach to a task (optional)" value={d.taskId} onChange={(v) => set({ taskId: v })} options={[{ value: '', label: 'No task' }, ...tasks.map((t) => ({ value: t.id, label: t.title }))]} /> : null}
      {editing ? <TextField label="Why is this changing?" required value={d.reason} onChangeText={(v) => set({ reason: v })} maxLength={500} error={errors.reason} helper="Recorded with your name and shown to the freelancer." /> : null}
      <View style={wr.row}>
        <Button label={submitLabel} loading={busy} onPress={submit} />
        <Button label="Cancel" variant="ghost" onPress={onCancel} />
      </View>
    </Section>
  );
}

function DeliverableCard({ d, o, data, projectId, onChanged }: { d: Deliverable; o: Overview; data: Data; projectId: string; onChanged: () => void }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [showChanges, setShowChanges] = useState(false);
  const [showTalk, setShowTalk] = useState(false);
  const canSubmit = o.viewer.writable && o.viewer.role === 'freelancer' && (d.state === 'awaiting_submission' || d.state === 'changes_requested');
  const canEdit = o.viewer.canManage && d.state !== 'approved';
  if (editing) {
    return (
      <DeliverableForm
        title="Edit deliverable" projectId={projectId} deliverableId={d.id} milestones={data.milestones} tasks={data.tasks} submitLabel="Save change" onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); onChanged(); }}
        initial={{ title: d.title, description: d.description, acceptance: d.acceptance, expectedFormat: d.expectedFormat, dueDate: d.dueDate ?? '', milestoneId: d.milestone?.id ?? '', taskId: d.task?.id ?? '', reason: '' }}
      />
    );
  }
  const cycle = d.versions.filter((v) => v.review?.decision === 'changes_requested').length;
  return (
    <Card>
      <View style={wr.row}>
        <Text style={[wr.bold, { flexGrow: 1, flexShrink: 1 }]}>{d.title}</Text>
        <StatusBadge label={DELIVERABLE_STATE_LABEL[d.state]} tone={TONE[d.state]} />
      </View>
      {d.description ? <Text style={wr.text}>{d.description}</Text> : null}
      <Text style={wr.small}>{`Expected format: ${d.expectedFormat || 'Not specified'} · Due: ${shortDate(d.dueDate)}`}</Text>
      {d.acceptance ? <Text style={wr.small}>{`Acceptance criteria: ${d.acceptance}`}</Text> : null}
      <Text style={wr.small}>{`Attached to: ${d.task ? `task "${d.task.title}"` : d.milestone ? `milestone "${d.milestone.title}"` : 'the project scope'}`}</Text>
      {d.state === 'changes_requested' ? (
        <Banner tone="warning">
          {(() => {
            const req = latestChangeRequest(d.versions);
            return req
              ? `Revision cycle ${cycle + 1}: ${req.reviewer} asked for changes to version ${req.versionNo}: “${req.feedback}”`
              : `Revision cycle ${cycle + 1}: a new version is needed. Earlier versions and feedback stay visible below.`;
          })()}
        </Banner>
      ) : null}
      {o.viewer.role === 'company' && d.state === 'submitted' && d.versions.length ? <Button label="Review the submitted version" onPress={() => router.push(`/projects/${projectId}/deliverables/${d.versions[d.versions.length - 1]!.id}` as never)} /> : null}
      {canSubmit ? <SubmitPanel d={d} projectId={projectId} onChanged={onChanged} /> : null}

      <Text style={wr.bold}>Version history (oldest first)</Text>
      {d.versions.length === 0 ? <Text style={wr.small}>Nothing has been submitted yet.</Text> : d.versions.map((v) => <VersionRow key={v.id} v={v} projectId={projectId} canReview={o.viewer.role === 'company' && v.isCurrent && d.state === 'submitted' && o.viewer.writable} />)}

      {d.changes.length > 0 ? (
        <>
          <Button label={showChanges ? 'Hide changes to this deliverable' : `Changes to this deliverable (${d.changes.length})`} variant="ghost" onPress={() => setShowChanges((v) => !v)} />
          {showChanges ? d.changes.map((c, i) => (
            <View key={`${c.at}-${i}`} style={wr.block}>
              <Text style={wr.small}>{`${shortDate(c.at)} · changed by ${c.by} · ${c.reason}`}</Text>
              {describeChange(c).map((line) => <Text key={line} style={wr.small}>{line}</Text>)}
            </View>
          )) : null}
        </>
      ) : null}
      <Button label={showTalk ? 'Hide comments' : 'Comments on this deliverable'} variant="ghost" onPress={() => setShowTalk((v) => !v)} />
      {showTalk ? <MessageThread projectId={projectId} scope={{ deliverableId: d.id }} writable={o.viewer.writable} /> : null}
      <View style={wr.row}>
        {canEdit ? <Button label="Edit" variant="ghost" accessibilityLabel={`Edit ${d.title}`} onPress={() => setEditing(true)} /> : null}
      </View>
      {d.state === 'approved' ? <Text style={wr.small}>Approved. This records that the work was accepted for the project; it is not a payment.</Text> : null}
    </Card>
  );
}

function VersionRow({ v, projectId, canReview }: { v: DeliverableVersion; projectId: string; canReview: boolean }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  return (
    <View style={[wr.block, { borderLeftWidth: 3, borderLeftColor: v.isCurrent ? colors.accent : colors.border, paddingLeft: 12 }]}>
      <View style={wr.row}>
        <Text style={wr.bold}>{`Version ${v.versionNo}`}</Text>
        {v.isCurrent ? <StatusBadge label="Current version" tone="info" /> : null}
        {v.isApproved ? <StatusBadge label="Approved version" tone="success" /> : null}
      </View>
      <Text style={wr.small}>{`Submitted by ${v.submitter} · ${v.submittedAt.slice(0, 16).replace('T', ' ')} UTC`}</Text>
      {v.note ? <Text style={wr.text}>{`Note: ${v.note}`}</Text> : null}
      {v.kind === 'link' ? <Text style={wr.text}>{`Link supplied by the freelancer: ${v.externalUrl || 'not shown'}`}</Text> : v.file ? <Text style={wr.text}>{`${v.file.name} · ${formatSize(v.file.sizeBytes)}`}</Text> : null}
      {v.review ? (
        <View style={wr.block}>
          <StatusBadge label={v.review.decision === 'approved' ? 'Approved' : 'Changes requested'} tone={v.review.decision === 'approved' ? 'success' : 'danger'} />
          <Text style={wr.small}>{`by ${v.review.reviewer} on ${v.review.at.slice(0, 10)}`}</Text>
          {v.review.feedback ? <Text style={wr.text}>{`Feedback: ${v.review.feedback}`}</Text> : null}
        </View>
      ) : (
        <Text style={wr.small}>{v.isCurrent ? 'Waiting for review.' : 'No review recorded.'}</Text>
      )}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <View style={wr.row}>
        {v.kind === 'file' && v.file ? <Button label="Download" variant="secondary" accessibilityLabel={`Download version ${v.versionNo}`} loading={busy} onPress={() => run(async () => { await Linking.openURL(await getFileUrl(v.file!.bucket, v.file!.ref)); })} /> : null}
        <Button label="Open this version" variant={canReview ? 'primary' : 'secondary'} accessibilityLabel={`Open version ${v.versionNo}`} onPress={() => router.push(`/projects/${projectId}/deliverables/${v.id}` as never)} />
      </View>
    </View>
  );
}

function SubmitPanel({ d, projectId, onChanged }: { d: Deliverable; projectId: string; onChanged: () => void }) {
  const [mode, setMode] = useState<'file' | 'link'>('file');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction();
  const next = d.currentVersionNo + 1;
  return (
    <View style={wr.block}>
      <Text style={wr.bold}>{`Submit version ${next}`}</Text>
      <Text style={wr.small}>Every submission is a new version. Earlier versions are never replaced or deleted.</Text>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <TextField label="Short note for the reviewer (optional)" value={note} onChangeText={setNote} multiline maxLength={2000} />
      <SegmentTabs accessibilityLabel="How to submit this version" value={mode} onChange={(k) => setMode(k as 'file' | 'link')} options={[{ key: 'file', label: 'Upload a file' }, { key: 'link', label: 'Share a link' }]} />
      {mode === 'file' ? (
        <FileUploader projectId={projectId} bucket="deliverables" label="Choose a file and submit" disabled={busy} onDone={(fileId) => void run(async () => { await submitDeliverableFile(d.id, fileId, note); onChanged(); })} />
      ) : (
        <>
          <TextField label="Link" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} maxLength={480} error={url && !isAllowedLink(url) ? `Use ${ALLOWED_LINKS_TEXT}.` : undefined} helper="The reviewer sees the link as text you supplied. The marketplace does not check what it points to." />
          <Button label="Submit link" loading={busy} disabled={!isAllowedLink(url)} onPress={() => run(async () => { await submitDeliverableLink(d.id, url, note); onChanged(); })} />
        </>
      )}
    </View>
  );
}
