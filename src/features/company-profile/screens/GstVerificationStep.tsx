import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CompanyStepError, CompanyStepFrame, CompanyStepLoading, type CompanyStepProps } from './CompanyStepFrame';
import { PublishGate } from './PublishGate';
import { getMyCompany, type MyCompany } from '../companyRepository';
import { deferGst, getGstInfo, getGstStatus, submitGst, type GstInfo } from '../gstRepository';
import { Banner, Button, Card, Checkbox, StatusBadge } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { DEMO_GSTIN_FIXTURES } from '../../../../supabase/functions/_shared/gstin.ts';
import { GST_FAILURE_TEXT, GST_NOTICES, GST_STATE_TEXT, GST_WHY_REQUIRED } from '@/shared/content/privacy';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

const DEMO_OUTCOME: Record<string, string> = {
  found: 'active business (matches the name "Demo Trading Co")',
  not_found: 'not found',
  pending: 'stays pending',
  needs_support: 'needs manual support',
};

/**
 * GST verification step.
 *  - The GSTIN is never sent from here: the server reads the saved GSTIN and sends it
 *    to the approved provider. This screen only asks for consent and shows the result.
 *  - "Format checked" is shown as exactly that. A demo result is "Demo verified (demo only)".
 *  - If the service is down or not configured we say so; success is never assumed.
 */
export function GstVerificationStep(props: CompanyStepProps) {
  const load = useAsync(async () => ({ company: await getMyCompany(), info: await getGstInfo() }));
  if (load.status === 'error') return <CompanyStepError error={load.error} onRetry={load.reload} />;
  if (load.status === 'loading') return <CompanyStepLoading />;
  if (!load.data.company) {
    return (
      <CompanyStepFrame step="verification" mode={props.mode} onBack={props.onBack}>
        <Banner tone="info">Add your company details first. Verification uses the GSTIN you save there.</Banner>
      </CompanyStepFrame>
    );
  }
  return <GstForm {...props} initial={load.data.company} info={load.data.info} />;
}

function GstForm({ mode, onDone, onBack, initial, info }: CompanyStepProps & { initial: MyCompany; info: GstInfo }) {
  const router = useRouter();
  const [company, setCompany] = useState<MyCompany>(initial);
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const v = company.verification;
  const text = GST_STATE_TEXT[v.state] ?? GST_STATE_TEXT.not_started!;
  const notice = GST_NOTICES[info.mode];
  const canCollect = info.mode !== 'unavailable';
  const done = v.state !== 'not_started';
  const finished = v.state === 'verified' || v.state === 'demo_verified';
  const reason = v.failureCode ? GST_FAILURE_TEXT[v.failureCode] : undefined;
  const masked = company.gstin ? `ending ${company.gstin.slice(-4)}` : 'not saved';

  const refresh = async () => {
    const next = await getGstStatus();
    if (mounted.current) setCompany((c) => ({ ...c, verification: next }));
    // can_publish comes from the server too: re-read the whole record.
    const full = await getMyCompany();
    if (full && mounted.current) setCompany(full);
  };

  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setFormError(null);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setFormError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const submit = () => {
    setConsentError(consent ? undefined : 'Please accept the notice to continue.');
    if (!consent) return;
    return run(() => submitGst(true));
  };
  const editDetails = () => router.push((mode === 'onboarding' ? '/onboarding/details' : '/company/profile/details') as never);

  // Steps are text + marker, never colour alone.
  const progress: { label: string; state: 'done' | 'current' | 'todo' }[] = [
    { label: 'Company details saved', state: 'done' },
    { label: 'GSTIN format checked (not verified)', state: v.state === 'not_started' || v.state === 'unavailable' ? 'current' : 'done' },
    { label: 'Submitted to the verification service', state: ['pending', 'verified', 'failed', 'needs_support', 'demo_verified'].includes(v.state) ? 'done' : 'todo' },
    { label: 'Result', state: finished ? 'done' : v.state === 'pending' ? 'current' : 'todo' },
  ];

  return (
    <CompanyStepFrame step="verification" mode={mode} subtitle="Verification is required before you can publish jobs." onBack={onBack}>
      <Card>
        <Text style={styles.title}>Why we ask for your GSTIN</Text>
        <Text style={styles.text}>{GST_WHY_REQUIRED}</Text>
      </Card>

      <Card>
        <Text style={styles.title}>Your verification status</Text>
        <StatusBadge label={text.label} tone={text.tone} />
        <Text style={styles.text}>{text.detail}</Text>
        {reason && (v.state === 'failed' || v.state === 'needs_support') ? <Text style={styles.text}>{reason}</Text> : null}
        <Text style={styles.small}>GSTIN {masked}</Text>
        <View accessibilityRole="list" style={styles.steps}>
          {progress.map((p) => (
            <Text key={p.label} style={[styles.small, p.state === 'current' && styles.current]}>
              {p.state === 'done' ? '✓' : p.state === 'current' ? '→' : '○'} {p.label}
            </Text>
          ))}
        </View>
        <Banner tone="info">{`Next step: ${text.next}`}</Banner>
        <PublishGate company={company} showBadge={false} />
      </Card>

      <Card>
        <Text style={styles.title}>{notice.title}</Text>
        {notice.paragraphs.map((p) => (
          <Text key={p} style={styles.text}>
            {p}
          </Text>
        ))}
        {!info.reachable ? (
          <Banner tone="warning">The verification service could not be reached right now. Nothing was submitted and nothing is marked as verified. You can try again later.</Banner>
        ) : null}
        {info.mode === 'sandbox' ? (
          <View style={styles.block}>
            <Text style={styles.small}>{'Synthetic demo GSTINs (not real businesses). Use the company name "Demo Trading Co" and enter one of these in your company details:'}</Text>
            {Object.entries(DEMO_GSTIN_FIXTURES).map(([k, f]) => (
              <Text key={k} style={styles.small}>
                {k}: {f.active === false ? 'inactive registration' : (DEMO_OUTCOME[f.result] ?? f.result)}
              </Text>
            ))}
          </View>
        ) : null}

        {canCollect && !finished && notice.consentLabel ? (
          <Checkbox
            label={notice.consentLabel}
            checked={consent}
            onChange={(c) => {
              setConsent(c);
              setConsentError(undefined);
            }}
            error={consentError}
          />
        ) : null}
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        {canCollect && !finished ? (
          <Button label={v.state === 'pending' ? 'Check again' : done && v.state !== 'format_checked' ? 'Submit again' : 'Submit for verification'} onPress={submit} loading={busy} />
        ) : null}
        {!finished && (v.state === 'failed' || v.state === 'needs_support' || v.state === 'not_started' || v.state === 'format_checked') ? (
          <Button label="Edit company name or GSTIN" variant="ghost" onPress={editDetails} />
        ) : null}
      </Card>

      {canCollect || done ? (
        <Button label={mode === 'onboarding' ? 'Continue' : 'Done'} onPress={() => onDone()} disabled={!done} />
      ) : (
        <Button
          label="Continue (verification pending setup)"
          onPress={() =>
            run(async () => {
              await deferGst();
              await onDone();
            })
          }
          loading={busy}
        />
      )}
      {canCollect && !done ? <Text style={styles.small}>Submit your GSTIN for verification to continue.</Text> : null}
    </CompanyStepFrame>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.xs },
  steps: { gap: spacing.xs },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  current: { color: colors.text, fontWeight: '700' },
});
