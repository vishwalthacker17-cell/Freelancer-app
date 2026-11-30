import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { StepError, StepFrame, StepLoading, type StepProps } from './StepFrame';
import { getDetails, getMinimumAge, saveDetails, type FreelancerDetails } from '../profileRepository';
import { EMPLOYMENT_OPTIONS, normalisePhone, validateDetails, type DetailsField, type Errors } from '../validation';
import { Banner, Button, Card, ChoiceGroup, ReadOnlyField, TextField } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import type { EmploymentStatus } from '@/lib/supabase/database.types';
import { AGE_NOTICE, LOCATION_NOTICE, PHONE_NOTICE } from '@/shared/content/privacy';
import { colors, fontSize, lineHeight } from '@/theme/tokens';

export function DetailsStep(props: StepProps) {
  const load = useAsync(async () => ({ details: await getDetails(), minAge: await getMinimumAge() }));
  if (load.status === 'loading') return <StepLoading />;
  if (load.status === 'error') return <StepError error={load.error} onRetry={load.reload} />;
  return <DetailsForm {...props} details={load.data.details} minAge={load.data.minAge} />;
}

function DetailsForm({ mode, onDone, onBack, details, minAge }: StepProps & { details: FreelancerDetails; minAge: number | null }) {
  // Pre-filled from saved data so a returning user does not retype anything.
  const [displayName, setDisplayName] = useState(details.displayName);
  const [phone, setPhone] = useState(details.phone);
  const [age, setAge] = useState(details.age === null ? '' : String(details.age));
  const [city, setCity] = useState(details.city);
  const [employment, setEmployment] = useState<EmploymentStatus | null>(details.employmentStatus);
  const [headline, setHeadline] = useState(details.headline);
  const [errors, setErrors] = useState<Errors<DetailsField>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const submit = async () => {
    if (busy) return;
    setFormError(null);
    const found = validateDetails({ displayName, phone, age, city, employmentStatus: employment, headline }, minAge);
    setErrors(found);
    if (Object.keys(found).length > 0 || !employment) return;
    setBusy(true);
    try {
      await saveDetails({ displayName, phone, age: Number(age.trim()), city, employmentStatus: employment, headline });
      await onDone();
    } catch (e) {
      setFormError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <StepFrame step="details" mode={mode} subtitle="Fields marked * are required." onBack={onBack}>
      {minAge === null ? (
        <Banner tone="error">
          Freelancer sign-up is not open yet: the minimum age has not been configured by the team. Please check back later.
        </Banner>
      ) : null}
      <Card>
        <TextField label="Your name" required value={displayName} onChangeText={setDisplayName} autoComplete="name" maxLength={80} error={errors.displayName} />
        <ReadOnlyField label="Email" value={details.email ?? 'Not available'} helper="From your account. It is not shown publicly." />
        <TextField
          label="Phone number"
          required
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          helper={PHONE_NOTICE}
          error={errors.phone}
        />
        {phone && normalisePhone(phone) ? <Text style={styles.small}>We will store it as {normalisePhone(phone)}</Text> : null}
        <TextField label="Age" required value={age} onChangeText={setAge} keyboardType="number-pad" maxLength={3} helper={AGE_NOTICE} error={errors.age} />
        <TextField label="City / area" required value={city} onChangeText={setCity} autoComplete="off" maxLength={80} helper={LOCATION_NOTICE} error={errors.city} />
        <ChoiceGroup<EmploymentStatus>
          label="Current employment status *"
          value={employment}
          onChange={setEmployment}
          options={EMPLOYMENT_OPTIONS}
          error={errors.employmentStatus}
        />
        <TextField
          label="Professional headline (optional)"
          value={headline}
          onChangeText={setHeadline}
          maxLength={120}
          helper="A short line employers see, for example “UI designer, 2 years”. You can add this later."
          error={errors.headline}
        />
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <Button label={mode === 'onboarding' ? 'Save and continue' : 'Save'} onPress={submit} loading={busy} disabled={minAge === null} />
      </Card>
    </StepFrame>
  );
}

const styles = StyleSheet.create({ small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted } });
