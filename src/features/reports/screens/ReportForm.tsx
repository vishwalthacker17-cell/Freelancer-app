import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SafetyTips } from './SafetyTips';
import { submitReport } from '../reportRepository';
import { DETAILS_HELP, DETAILS_MAX, REPORT_NOTICE, categoriesFor, confirmationText, targetTypeOf, validateReport, type TargetKind } from '../reportModel';
import { Banner, Button, Card, ChoiceGroup, TextField } from '@/components';
import { toAppError } from '@/lib/errors';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

const NOUN: Record<TargetKind, string> = { job: 'this job', company: 'this company', applicant: 'this applicant', project_party: 'the other person in this project' };

/**
 * A button that opens the report form for one target. `id` is a job id, company id, application id or project id
 * (by kind): the server works out who is being reported from it, so a client can never name an arbitrary user.
 */
export function ReportAction({ kind, id, label }: { kind: TargetKind; id: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.block}>
      <Button label={open ? 'Cancel report' : label ?? 'Report'} variant="secondary" onPress={() => setOpen((v) => !v)} accessibilityLabel={`${open ? 'Cancel report' : label ?? 'Report'}`} />
      {open ? <ReportForm kind={kind} id={id} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

export function ReportForm({ kind, id, onClose }: { kind: TargetKind; id: string; onClose: () => void }) {
  const type = targetTypeOf(kind);
  const [category, setCategory] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    const problem = validateReport(category, type, details);
    setError(problem);
    if (problem || !category) return;
    setBusy(true);
    try {
      const result = await submitReport(kind, id, category, details);
      setReference(result.reference);
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };

  if (reference) {
    return (
      <Card>
        <Banner tone="success">{confirmationText(reference)}</Banner>
        <Text style={styles.small}>{REPORT_NOTICE}</Text>
        <Button label="Close" variant="secondary" onPress={onClose} />
      </Card>
    );
  }
  return (
    <Card>
      <Text accessibilityRole="header" style={styles.title}>{`Report ${NOUN[kind]}`}</Text>
      <Text style={styles.small}>{REPORT_NOTICE}</Text>
      <SafetyTips compact />
      <ChoiceGroup<string>
        label="What best describes the problem?"
        value={category}
        onChange={(v) => { setCategory(v); setError(null); }}
        options={categoriesFor(type).map((c) => ({ value: c.value, label: c.label, description: c.hint }))}
      />
      <TextField label="Details (optional)" value={details} onChangeText={setDetails} multiline maxLength={DETAILS_MAX} helper={`${DETAILS_HELP} ${details.length}/${DETAILS_MAX}`} />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button label="Send report" onPress={submit} loading={busy} />
    </Card>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
