import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { addNote, getReport, resolveReport, startReview } from '../reportRepository';
import {
  ACTION_LABEL, CATEGORY_LABEL, ENFORCEMENT_NOTICE, OUTCOMES, OUTCOME_LABEL, RATIONALE_MIN, STATE_LABEL, when,
  type Outcome, type ReportDetail,
} from '../reportModel';
import { Banner, Button, Card, ChoiceGroup, ErrorState, LoadingState, Screen, StatusBadge, TextField } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {children}
    </Card>
  );
}

/**
 * One report for a moderator: what was reported, the reporter (moderators only), the full history, and the steps the
 * database allows from the current state. Every step needs a written rationale and is recorded. Report text and target
 * content are shown as plain text and are untrusted.
 */
export function ModerationDetail({ reportId }: { reportId: string }) {
  const load = useAsync(() => getReport(reportId));
  if (load.status === 'loading') return <Screen title="Report"><LoadingState label="Opening report" /></Screen>;
  if (load.status === 'error') return <Screen title="Report"><ErrorState kind={load.error.kind} onRetry={load.reload} /></Screen>;
  return <Body d={load.data} reload={load.reload} />;
}

function Body({ d, reload }: { d: ReportDetail; reload: () => void }) {
  const router = useRouter();
  const [mode, setMode] = useState<'none' | 'note' | 'dismiss' | 'action'>('none');
  const [text, setText] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      setMode('none');
      setText('');
      setOutcome(null);
      setConfirm(false);
      reload();
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const short = text.trim().length < (mode === 'note' ? 5 : RATIONALE_MIN);
  const t = d.target;
  return (
    <Screen title={d.reference} subtitle={CATEGORY_LABEL[d.category] ?? d.category} actions={<StatusBadge label={STATE_LABEL[d.state]} tone={d.state === 'open' ? 'warning' : d.state === 'reviewing' ? 'info' : d.state === 'actioned' ? 'success' : 'neutral'} />}>
      <Button label="Back to the queue" variant="secondary" onPress={() => router.replace('/admin/reports' as never)} />
      <Banner tone="info">Moderators only. A report is a request for review, not a finding. Do not contact the reported person about this report.</Banner>

      <Section title="Report">
        <Text style={styles.small}>{`Received ${when(d.createdAt)}${d.reviewedAt ? ` · reviewed ${when(d.reviewedAt)}` : ''}`}</Text>
        <Text style={styles.text}>{d.details || 'No written details were added.'}</Text>
        <Text style={styles.small}>{`Reporter (visible to moderators only): ${d.reporter.name}, ${d.reporter.role}`}</Text>
        {d.otherReports > 0 ? <Text style={styles.text}>{`${d.otherReports} other report${d.otherReports === 1 ? '' : 's'} on the same target. This is a count, not a verdict.`}</Text> : <Text style={styles.small}>No other reports on this target.</Text>}
      </Section>

      <Section title="What was reported">
        <Text style={styles.bold}>{t.label}</Text>
        {t.type === 'job' ? (
          <>
            <Text style={styles.small}>{`Job · ${t.state} · ${t.company}`}</Text>
            <Text style={styles.text}>{t.description || 'No description.'}</Text>
            {t.deliverables ? <Text style={styles.text}>{`Deliverables: ${t.deliverables}`}</Text> : null}
          </>
        ) : (
          <Text style={styles.small}>{`${t.role || 'account'} · account ${t.accountState || 'unknown'}${t.company ? ` · ${t.company}` : ''}`}</Text>
        )}
        <Text style={styles.small}>This view shows public listing content only. A report does not give access to private profiles, CVs, files or contact details.</Text>
      </Section>

      <Section title="History">
        {d.history.length === 0 ? <Text style={styles.small}>No moderator activity yet.</Text> : d.history.map((h, i) => (
          <View key={`${h.at}-${i}`} style={styles.block}>
            <Text style={styles.bold}>{`${ACTION_LABEL[h.action] ?? h.action} · ${h.moderator} · ${when(h.at)}`}</Text>
            {h.toState && h.fromState !== h.toState ? <Text style={styles.small}>{`${STATE_LABEL[h.fromState as keyof typeof STATE_LABEL] ?? h.fromState} → ${STATE_LABEL[h.toState as keyof typeof STATE_LABEL] ?? h.toState}`}</Text> : null}
            {h.outcome ? <Text style={styles.text}>{`Outcome: ${OUTCOME_LABEL[h.outcome] ?? h.outcome}`}</Text> : null}
            {h.rationale ? <Text style={styles.text}>{h.rationale}</Text> : null}
          </View>
        ))}
      </Section>

      <Section title="Actions">
        {error ? <Banner tone="error">{error}</Banner> : null}
        {mode === 'none' ? (
          <View style={styles.row}>
            {d.can.startReview ? <Button label="Start review" loading={busy} onPress={() => run(() => startReview(d.id))} /> : null}
            {d.can.note ? <Button label="Add internal note" variant="secondary" onPress={() => setMode('note')} /> : null}
            {d.can.action ? <Button label="Record an action" variant="secondary" onPress={() => setMode('action')} /> : null}
            {d.can.dismiss ? <Button label="Dismiss" variant="secondary" onPress={() => setMode('dismiss')} /> : null}
          </View>
        ) : (
          <View style={styles.block}>
            {mode === 'action' ? (
              <>
                <Banner tone="info">{ENFORCEMENT_NOTICE}</Banner>
                <ChoiceGroup<Outcome> label="Outcome to record" value={outcome} onChange={setOutcome} options={OUTCOMES} />
              </>
            ) : null}
            <TextField
              label={mode === 'note' ? 'Internal note' : 'Rationale (kept in the internal history)'}
              value={text}
              onChangeText={setText}
              multiline
              maxLength={1000}
              helper={mode === 'note' ? 'Moderators only.' : `At least ${RATIONALE_MIN} characters. Not shown to the reporter or the reported person.`}
            />
            {confirm && mode !== 'note' ? <Banner tone="info">{`Confirm: ${mode === 'dismiss' ? 'dismiss this report' : 'record this action'}. It is added to the history and cannot be undone.`}</Banner> : null}
            <View style={styles.row}>
              {mode === 'note' ? (
                <Button label="Save note" loading={busy} disabled={short} onPress={() => run(() => addNote(d.id, text))} />
              ) : confirm ? (
                <Button label={mode === 'dismiss' ? 'Confirm: dismiss' : 'Confirm: record action'} loading={busy} onPress={() => run(() => resolveReport(d.id, mode === 'dismiss' ? 'dismissed' : 'actioned', mode === 'dismiss' ? null : outcome, text))} />
              ) : (
                <Button label={mode === 'dismiss' ? 'Dismiss report' : 'Record action'} disabled={short || (mode === 'action' && !outcome)} onPress={() => setConfirm(true)} />
              )}
              <Button label="Cancel" variant="secondary" onPress={() => { setMode('none'); setText(''); setOutcome(null); setConfirm(false); setError(null); }} />
            </View>
          </View>
        )}
        {d.state === 'actioned' || d.state === 'dismissed' ? <Text style={styles.small}>This report is resolved. You can still add internal notes.</Text> : null}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  block: { gap: spacing.xs },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  bold: { fontSize: fontSize.body, lineHeight: lineHeight.body, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
