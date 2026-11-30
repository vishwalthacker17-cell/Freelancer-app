import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import { Linking, Text, View } from 'react-native';

import { WorkroomData, Section, shortDate, useAction, wr } from './WorkroomParts';
import { discardFile, getFileUrl, listFiles, registerFile, removeFile, uploadRegistered, type PendingFile } from '../workroomRepository';
import { FILE_TYPE_NAMES, FILE_TYPES, formatSize, typeLabel, type ProjectFile } from '../workroomModel';
import { Banner, Button, Card, EmptyState, TextField } from '@/components';
import { toAppError } from '@/lib/errors';

type Phase = { name: 'idle' } | { name: 'working'; label: string } | { name: 'retry'; pending: PendingFile; bytes: ArrayBuffer; message: string };

/**
 * Pick -> validate (type, size, real content) -> register -> upload, with a retry that re-uses the registered record.
 * The upload has no byte-level progress callback in the client library, so progress is shown as a working state with a
 * clear success, failure and Retry; it is not a percentage.
 */
export function FileUploader({ projectId, taskId, milestoneId, bucket = 'project-files', label = 'Upload a file', onDone, disabled }: {
  projectId: string; taskId?: string; milestoneId?: string; bucket?: 'project-files' | 'deliverables'; label?: string; disabled?: boolean;
  onDone: (fileId: string) => void;
}) {
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [version, setVersion] = useState('');

  const finish = async (pending: PendingFile, bytes: ArrayBuffer) => {
    setPhase({ name: 'working', label: 'Uploading…' });
    try {
      await uploadRegistered(pending, bytes);
      setPhase({ name: 'idle' });
      setVersion('');
      setMessage({ tone: 'success', text: 'The file was uploaded.' });
      onDone(pending.id);
    } catch (e) {
      setPhase({ name: 'retry', pending, bytes, message: toAppError(e).message });
    }
  };
  const choose = async () => {
    setMessage(null);
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: Object.values(FILE_TYPES), copyToCacheDirectory: true, multiple: false });
      if (r.canceled || !r.assets[0]) return;
      const a = r.assets[0];
      setPhase({ name: 'working', label: 'Checking the file…' });
      const { pending, bytes } = await registerFile(projectId, { uri: a.uri, name: a.name, size: a.size ?? null, webFile: a.file }, { bucket, taskId, milestoneId, versionLabel: version });
      await finish(pending, bytes);
    } catch (e) {
      setPhase({ name: 'idle' });
      setMessage({ tone: 'error', text: toAppError(e).message });
    }
  };

  const busy = phase.name === 'working';
  return (
    <View style={wr.block}>
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
      {phase.name === 'retry' ? (
        <>
          <Banner tone="error">{phase.message}</Banner>
          <Button label="Retry upload" onPress={() => finish(phase.pending, phase.bytes)} />
          <Button label="Cancel" variant="ghost" onPress={() => { void discardFile(phase.pending.id); setPhase({ name: 'idle' }); }} />
        </>
      ) : (
        <>
          <TextField label="Version label (optional)" value={version} onChangeText={setVersion} maxLength={40} placeholder="For example v2 or final" />
          <Button label={label} accessibilityLabel={`${label}: choose a file from this device`} loading={busy} disabled={disabled} onPress={choose} />
          {phase.name === 'working' ? <Text accessibilityLiveRegion="polite" style={wr.text}>{phase.label}</Text> : null}
          <Text style={wr.small}>{`${FILE_TYPE_NAMES}, up to 25 MB. Files are private to this project's members.`}</Text>
        </>
      )}
    </View>
  );
}

export function FilesScreen({ projectId }: { projectId: string }) {
  return (
    <WorkroomData projectId={projectId} title="Files" loader={listFiles}>
      {({ o, data, reload }) => (
        <>
          {o.viewer.writable ? (
            <Section title="Upload" note={o.viewer.role === 'company' ? 'Reference files for the freelancer.' : 'Work files for the company.'}>
              <FileUploader projectId={projectId} onDone={reload} />
            </Section>
          ) : null}
          {data.length === 0 ? <EmptyState title="No files yet" message="Files shared in this project appear here. They are private to the people working on it." /> : data.map((f) => <FileRow key={f.id} f={f} onChanged={reload} writable={o.viewer.writable} />)}
        </>
      )}
    </WorkroomData>
  );
}

export function FileRow({ f, onChanged, writable }: { f: ProjectFile; onChanged: () => void; writable: boolean }) {
  const { busy, error, run } = useAction();
  const [confirm, setConfirm] = useState(false);
  return (
    <Card>
      <Text style={wr.bold}>{f.name}</Text>
      <Text style={wr.small}>{`${typeLabel(f.mime)} · ${formatSize(f.sizeBytes)} · uploaded by ${f.uploader.isMe ? 'you' : f.uploader.name} on ${shortDate(f.uploadedAt)}`}</Text>
      <Text style={wr.small}>{`Version: ${f.versionLabel || 'Not labelled'} · Task: ${f.task?.title ?? 'None'} · Milestone: ${f.milestone?.title ?? 'None'}${f.inDeliverable ? ' · Part of a deliverable' : ''}`}</Text>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <View style={wr.row}>
        <Button label="Download" variant="secondary" accessibilityLabel={`Download ${f.name}`} loading={busy} onPress={() => run(async () => { await Linking.openURL(await getFileUrl(f.bucket, f.ref)); })} />
        {writable && f.canRemove ? (
          confirm ? (
            <>
              <Button label="Confirm: remove" variant="danger" loading={busy} onPress={() => run(async () => { await removeFile(f.id); setConfirm(false); onChanged(); })} />
              <Button label="Keep" variant="secondary" onPress={() => setConfirm(false)} />
            </>
          ) : (
            <Button label="Remove" variant="secondary" accessibilityLabel={`Remove ${f.name}`} onPress={() => setConfirm(true)} />
          )
        ) : null}
      </View>
    </Card>
  );
}
