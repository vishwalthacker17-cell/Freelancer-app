import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { SectionFrame, VisibilityField, useMountedRef } from './ProfileParts';
import { StepError, StepLoading } from './StepFrame';
import { getAbout, saveAbout, type About } from '../aboutRepository';
import { validateAbout, type AboutField, type Errors } from '../validation';
import { Banner, Button, Card, TextField } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { useRouter } from 'expo-router';
import { colors, fontSize, lineHeight } from '@/theme/tokens';

/** About summary, experience summary, optional availability, and who can see the profile. */
export function AboutSection() {
  const load = useAsync(() => getAbout());
  if (load.status === 'loading') return <StepLoading />;
  if (load.status === 'error') return <StepError error={load.error} onRetry={load.reload} />;
  return <AboutForm initial={load.data} />;
}

function AboutForm({ initial }: { initial: About }) {
  const router = useRouter();
  const [form, setForm] = useState<About>(initial);
  const [errors, setErrors] = useState<Errors<AboutField>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const mounted = useMountedRef();
  const set = (patch: Partial<About>) => {
    setForm((f) => ({ ...f, ...patch }));
    setSaved(false);
  };

  const save = async () => {
    if (busy) return;
    setFormError(null);
    const found = validateAbout(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await saveAbout(form);
      if (mounted.current) setSaved(true);
    } catch (e) {
      setFormError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <SectionFrame title="About you" subtitle="Everything on this page is optional except what you choose to share.">
      <Card>
        <Text style={styles.small}>Your headline, city and employment status are in “Your details”.</Text>
        <TextField
          label="About (short summary)"
          value={form.summary}
          onChangeText={(v) => set({ summary: v })}
          multiline
          maxLength={2000}
          helper={`${form.summary.length}/2000. A few sentences about the work you do and want to do.`}
          error={errors.summary}
        />
        <TextField
          label="Experience summary"
          value={form.experienceSummary}
          onChangeText={(v) => set({ experienceSummary: v })}
          multiline
          maxLength={2000}
          helper="A short overview of your experience. Your detailed entries are under Work experience."
          error={errors.experienceSummary}
        />
        <TextField
          label="Availability (optional)"
          value={form.availability}
          onChangeText={(v) => set({ availability: v })}
          maxLength={300}
          helper="Only fill this in if you want to. For example “Weekday evenings and weekends”."
          error={errors.availability}
        />
        <VisibilityField label="Who can see your profile" value={form.visibility} onChange={(visibility) => set({ visibility })} />
        <Text style={styles.small}>
          Your phone number, age, email, PAN and CV are never part of your profile. Each work sample and experience entry also has its own visibility setting.
        </Text>
        {saved ? <Banner tone="success">Saved.</Banner> : null}
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <Button label="Save" onPress={save} loading={busy} />
        <Button label="See how companies see my profile" variant="secondary" onPress={() => router.push('/freelancer/accounts/profile/preview' as never)} />
      </Card>
    </SectionFrame>
  );
}

const styles = StyleSheet.create({ small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted } });
