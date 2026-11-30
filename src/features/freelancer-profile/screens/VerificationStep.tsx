import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { StepError, StepFrame, StepLoading, type StepProps } from './StepFrame';
import { deferVerification, getPanStatus, getVerifierInfo, submitPan, type PanStatus, type VerifierInfo } from '../verificationRepository';
import { isValidPanFormat, validatePanInput } from '../validation';
import { Banner, Button, Card, Checkbox, StatusBadge, TextField } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { DEMO_PAN_FIXTURES } from '../../../../supabase/functions/_shared/pan.ts';
import { PAN_NOTICES, PAN_WHAT_IS_KEPT, VERIFICATION_STATE_TEXT } from '@/shared/content/privacy';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

/**
 * PAN verification step.
 *  - The PAN lives ONLY in this component's memory. It is cleared the moment it
 *    is sent, is never put in a URL, storage, log or analytics, and is never
 *    echoed back on screen.
 *  - "Format checked" is shown as exactly that: it is NOT identity verification.
 *  - If the server has no verification service configured, the PAN is not sent
 *    anywhere: we record the honest "unavailable / pending setup" state.
 */
export function VerificationStep(props: StepProps) {
  const load = useAsync(async () => ({ status: await getPanStatus(), info: await getVerifierInfo() }));
  if (load.status === 'error') return <StepError error={load.error} onRetry={load.reload} />;
  if (load.status === 'loading') return <StepLoading />;
  return <VerificationForm {...props} initialStatus={load.data.status} info={load.data.info} />;
}

function VerificationForm({ mode, onDone, onBack, initialStatus, info }: StepProps & { initialStatus: PanStatus; info: VerifierInfo }) {
  const [status, setStatus] = useState<PanStatus>(initialStatus);
  const [pan, setPan] = useState('');
  const [consent, setConsent] = useState(false);
  const [panError, setPanError] = useState<string | undefined>();
  const [consentError, setConsentError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const notice = PAN_NOTICES[info.mode];
  const text = VERIFICATION_STATE_TEXT[status.state] ?? VERIFICATION_STATE_TEXT.not_started!;
  const formatOk = pan.trim().length > 0 && isValidPanFormat(pan);
  const canCollect = info.mode !== 'unavailable';
  const done = status.state !== 'not_started';

  const submit = async () => {
    if (busy) return;
    setFormError(null);
    const problem = validatePanInput(pan);
    setPanError(problem ?? undefined);
    setConsentError(consent ? undefined : 'Please accept the notice to continue.');
    if (problem || !consent) return;
    const value = pan;
    setPan(''); // clear the field immediately: the PAN must not linger in memory or on screen
    setBusy(true);
    try {
      setStatus(await submitPan(value, consent));
    } catch (e) {
      setFormError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const continueWithoutVerification = async () => {
    if (busy) return;
    setBusy(true);
    setFormError(null);
    try {
      setStatus(await deferVerification());
      await onDone();
    } catch (e) {
      setFormError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <StepFrame step="verification" mode={mode} subtitle="Identity verification is required to apply for work." onBack={onBack}>
      <Card>
        <Text style={styles.title}>Your verification status</Text>
        <StatusBadge label={text.label} tone={text.tone} />
        <Text style={styles.text}>{text.detail}</Text>
      </Card>

      <Card tone="muted">
        <Text style={styles.title}>Why this step is required</Text>
        <Text style={styles.text}>Applying for work needs a completed identity step, so companies know applicants have been checked by a verification provider.</Text>
        <Text style={styles.text}>A format check only shows that the PAN is written correctly. It is not verification. Only “Verified by provider” counts as verified, and a demo result is never shown as verified.</Text>
      </Card>

      <Card>
        <Text style={styles.title}>What is kept and who can see it</Text>
        {PAN_WHAT_IS_KEPT[info.mode].map((line) => (
          <Text key={line} style={styles.text}>{`•  ${line}`}</Text>
        ))}
      </Card>

      <Card>
        <Text style={styles.title}>{notice.title}</Text>
        {notice.paragraphs.map((p) => (
          <Text key={p} style={styles.text}>
            {p}
          </Text>
        ))}
        {!info.reachable ? <Banner tone="info">The verification service could not be reached, so it is treated as unavailable for now.</Banner> : null}
        {info.mode === 'sandbox' ? (
          <View style={styles.block}>
            <Text style={styles.small}>Synthetic demo values only (not real people):</Text>
            {Object.entries(DEMO_PAN_FIXTURES).map(([k, v]) => (
              <Text key={k} style={styles.small}>
                {k}: demo {v}
              </Text>
            ))}
          </View>
        ) : null}

        <TextField
          label="PAN"
          required={canCollect}
          value={pan}
          onChangeText={(v) => {
            setPan(v.toUpperCase());
            setPanError(undefined);
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          textContentType="none"
          maxLength={12}
          helper={canCollect ? 'Ten characters: 5 letters, 4 digits, then 1 letter.' : 'Format check only: this stays on your device and is not saved or sent.'}
          error={panError}
        />
        {pan.trim().length > 0 && !panError ? (
          formatOk ? (
            <StatusBadge label="Format checked, not identity verified" tone="warning" />
          ) : (
            <Text style={styles.small}>This does not look like a PAN yet.</Text>
          )
        ) : null}

        {canCollect && notice.consentLabel ? <Checkbox label={notice.consentLabel} checked={consent} onChange={(v) => { setConsent(v); setConsentError(undefined); }} error={consentError} /> : null}
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        {canCollect ? <Button label="Submit for verification" onPress={submit} loading={busy} /> : null}
      </Card>

      {canCollect ? (
        <Button label={mode === 'onboarding' ? 'Continue' : 'Done'} onPress={() => onDone()} disabled={!done} />
      ) : (
        <Button
          label={done ? (mode === 'onboarding' ? 'Continue' : 'Done') : 'Continue (verification pending setup)'}
          onPress={done ? () => onDone() : continueWithoutVerification}
          loading={busy}
        />
      )}
      {canCollect && !done ? <Text style={styles.small}>Submit your PAN to continue.</Text> : null}
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.xs },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
