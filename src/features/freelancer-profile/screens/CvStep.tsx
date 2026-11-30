import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { StepError, StepFrame, StepLoading, type StepProps } from './StepFrame';
import {
  discardCv,
  getCvSignedUrl,
  listMyCvs,
  registerCv,
  setCurrentCv,
  uploadRegisteredCv,
  type PendingCv,
} from '../cvRepository';
import { CV_TYPES } from '../validation';
import { Banner, Button, Card } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { CV_NOTICE } from '@/shared/content/privacy';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

type Phase =
  | { name: 'idle' }
  | { name: 'working'; label: string }
  | { name: 'retry'; pending: PendingCv; bytes: ArrayBuffer; message: string };

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function CvStep({ mode, onDone, onBack }: StepProps) {
  const load = useAsync(listMyCvs);
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  if (load.status === 'loading') return <StepLoading />;
  if (load.status === 'error') return <StepError error={load.error} onRetry={load.reload} />;
  const cvs = load.data;
  const current = cvs.find((c) => c.isCurrent) ?? null;

  const finish = async (pending: PendingCv, bytes: ArrayBuffer) => {
    setPhase({ name: 'working', label: 'Uploading…' });
    try {
      await uploadRegisteredCv(pending, bytes);
      await setCurrentCv(pending.id);
      setPhase({ name: 'idle' });
      setMessage({ tone: 'success', text: 'Your CV was uploaded and is now your current CV.' });
      load.reload();
    } catch (e) {
      setPhase({ name: 'retry', pending, bytes, message: toAppError(e).message });
    }
  };

  const choose = async () => {
    setMessage(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: Object.values(CV_TYPES),
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;
      const a = result.assets[0];
      setPhase({ name: 'working', label: 'Checking the file…' });
      const { pending, bytes } = await registerCv({ uri: a.uri, name: a.name, size: a.size ?? null, webFile: a.file });
      await finish(pending, bytes);
    } catch (e) {
      if (mounted.current) {
        setPhase({ name: 'idle' });
        setMessage({ tone: 'error', text: toAppError(e).message });
      }
    }
  };

  const preview = async (id: string) => {
    setMessage(null);
    try {
      const url = await getCvSignedUrl(id); // 60-second link, used immediately, never stored or logged
      await Linking.openURL(url);
    } catch (e) {
      setMessage({ tone: 'error', text: toAppError(e).message });
    }
  };

  return (
    <StepFrame step="cv" mode={mode} subtitle="Upload your CV as a PDF, DOC or DOCX file (maximum 5 MB)." onBack={onBack}>
      <Card>
        <Text style={styles.small}>{CV_NOTICE}</Text>
        {current ? (
          <View style={styles.block}>
            <Text style={styles.title}>Current CV</Text>
            <Text style={styles.text}>
              {current.originalName} · {kb(current.sizeBytes)}
            </Text>
            <Button label="Preview / download" variant="secondary" onPress={() => preview(current.id)} />
          </View>
        ) : (
          <Banner tone="info">You have not uploaded a CV yet.</Banner>
        )}
        {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}

        {phase.name === 'working' ? <Banner tone="info">{phase.label}</Banner> : null}
        {phase.name === 'retry' ? (
          <View style={styles.block}>
            <Banner tone="error">{phase.message}</Banner>
            <Button label="Retry upload" onPress={() => finish(phase.pending, phase.bytes)} />
            <Button
              label="Cancel this upload"
              variant="secondary"
              onPress={async () => {
                await discardCv(phase.pending.id);
                setPhase({ name: 'idle' });
              }}
            />
          </View>
        ) : null}
        <Button
          label={current ? 'Replace CV' : 'Choose a CV file'}
          variant={current ? 'secondary' : 'primary'}
          onPress={choose}
          disabled={phase.name !== 'idle'}
        />
        {current && cvs.length > 1 ? <Text style={styles.small}>Earlier versions are kept so applications you already sent are not changed.</Text> : null}
      </Card>
      <Button label={mode === 'onboarding' ? 'Continue' : 'Done'} onPress={() => onDone()} disabled={!current || phase.name !== 'idle'} />
      {!current ? <Text style={styles.small}>A CV is required to continue.</Text> : null}
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
