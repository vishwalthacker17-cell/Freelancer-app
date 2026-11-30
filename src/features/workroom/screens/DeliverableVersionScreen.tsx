import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Text, View } from 'react-native';

import { TONE } from './DeliverablesScreen';
import { MessageThread } from './MessageThread';
import { WorkroomData, Section, useAction, wr } from './WorkroomParts';
import { getDeliverableVersion, getFileUrl, reviewDeliverable } from '../workroomRepository';
import { DELIVERABLE_APPROVAL_NOTICE, DELIVERABLE_STATE_LABEL, formatSize, reviewProblem, typeLabel, type VersionDetail } from '../workroomModel';
import { Banner, Button, ErrorState, StatusBadge, TextField } from '@/components';

/** One specific version: what was submitted, when and by whom, its review, and (for the owning company) Approve or Request changes. */
export function DeliverableVersionScreen({ projectId, versionId }: { projectId: string; versionId: string }) {
  return (
    <WorkroomData projectId={projectId} title="Deliverable version" subtitle="" loader={() => getDeliverableVersion(versionId)}>
      {({ o, data, reload }) => (data.deliverable.projectId !== projectId ? <ErrorState kind="not_found" /> : <Body data={data} projectId={projectId} reload={reload} writable={o.viewer.writable} />)}
    </WorkroomData>
  );
}

function Body({ data, projectId, reload, writable }: { data: VersionDetail; projectId: string; reload: () => void; writable: boolean }) {
  const router = useRouter();
  const { deliverable: d, version: v } = data;
  const { busy, error, run } = useAction();
  return (
    <>
      <Section title={`${d.title} · version ${v.versionNo}`}>
        <View style={wr.row}>
          <StatusBadge label={DELIVERABLE_STATE_LABEL[d.state]} tone={TONE[d.state]} />
          {v.isCurrent ? <StatusBadge label="Current version" tone="info" /> : <StatusBadge label="Earlier version" tone="neutral" />}
          {v.isApproved ? <StatusBadge label="Approved version" tone="success" /> : null}
        </View>
        <Text style={wr.text}>{`Submitted by ${v.submitter} on ${v.submittedAt.slice(0, 16).replace('T', ' ')} UTC`}</Text>
        {v.note ? <Text style={wr.text}>{`Note: ${v.note}`}</Text> : <Text style={wr.small}>No note was added.</Text>}
        {d.expectedFormat ? <Text style={wr.small}>{`Expected format: ${d.expectedFormat}`}</Text> : null}
        {d.acceptance ? <Text style={wr.small}>{`Acceptance criteria: ${d.acceptance}`}</Text> : null}
        {error ? <Banner tone="error">{error}</Banner> : null}
        {v.kind === 'file' && v.file ? (
          <>
            <Text style={wr.text}>{`${v.file.name} · ${typeLabel(v.file.mime)} · ${formatSize(v.file.sizeBytes)}`}</Text>
            <Button label="Download this file" variant="secondary" loading={busy} onPress={() => run(async () => { await Linking.openURL(await getFileUrl(v.file!.bucket, v.file!.ref)); })} />
          </>
        ) : null}
        {v.kind === 'link' ? (
          <>
            <Text style={wr.text}>{`Link supplied by the freelancer: ${v.externalUrl || 'not shown'}`}</Text>
            <Text style={wr.small}>Opening it leaves this app. The marketplace has not checked what it points to.</Text>
            {v.externalUrl ? <Button label="Open link" variant="secondary" onPress={() => void Linking.openURL(v.externalUrl)} /> : null}
          </>
        ) : null}
      </Section>

      <Section title="Review">
        {v.review ? (
          <>
            <StatusBadge label={v.review.decision === 'approved' ? 'Approved' : 'Changes requested'} tone={v.review.decision === 'approved' ? 'success' : 'danger'} />
            <Text style={wr.small}>{`By ${v.review.reviewer} on ${v.review.at.slice(0, 16).replace('T', ' ')} UTC`}</Text>
            <Text style={wr.text}>{v.review.feedback || 'No written feedback.'}</Text>
          </>
        ) : (
          <Text style={wr.text}>{v.isCurrent ? 'This version is waiting for review.' : 'No review was recorded for this version.'}</Text>
        )}
        {data.canReview ? <ReviewPanel versionId={v.id} onDone={reload} /> : null}
      </Section>
      <Section title="Comments on this deliverable">
        <MessageThread projectId={projectId} scope={{ deliverableId: d.id }} writable={writable} />
      </Section>
      <Button label="Back to all versions" variant="ghost" onPress={() => router.replace(`/projects/${projectId}/deliverables` as never)} />
    </>
  );
}

function ReviewPanel({ versionId, onDone }: { versionId: string; onDone: () => void }) {
  const [feedback, setFeedback] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [mode, setMode] = useState<'choose' | 'approve' | 'changes'>('choose');
  const { busy, error, run } = useAction();
  const cancel = () => { setMode('choose'); setProblem(null); };
  return (
    <View style={wr.block}>
      <Text style={wr.bold}>Your decision</Text>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {mode === 'choose' ? (
        <View style={wr.row}>
          <Button label="Approve" onPress={() => { setProblem(null); setMode('approve'); }} />
          <Button label="Request changes" variant="secondary" onPress={() => { setProblem(null); setMode('changes'); }} />
        </View>
      ) : mode === 'changes' ? (
        <>
          <Text style={wr.text}>Say what needs to change. The freelancer sees this feedback and submits a new version. This version and your feedback stay in the history.</Text>
          <TextField label="What needs to change? *" value={feedback} onChangeText={(v) => { setFeedback(v); setProblem(null); }} multiline maxLength={4000} error={problem ?? undefined} helper="Be specific: which part, what is wrong, what done looks like." />
          <Button
            label="Send change request"
            loading={busy}
            onPress={() => {
              const p = reviewProblem('changes_requested', feedback);
              setProblem(p);
              if (!p) void run(async () => { await reviewDeliverable(versionId, 'changes_requested', feedback); onDone(); });
            }}
          />
          <Button label="Cancel" variant="ghost" onPress={cancel} />
        </>
      ) : (
        <>
          <Banner tone="info">{DELIVERABLE_APPROVAL_NOTICE}</Banner>
          <TextField label="Feedback (optional)" value={feedback} onChangeText={setFeedback} multiline maxLength={4000} />
          <Button label="Confirm: approve this version" loading={busy} onPress={() => run(async () => { await reviewDeliverable(versionId, 'approved', feedback); onDone(); })} />
          <Button label="Not yet" variant="ghost" onPress={cancel} />
        </>
      )}
    </View>
  );
}