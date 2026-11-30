import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { CompanyStepError, CompanyStepFrame, CompanyStepLoading, type CompanyStepProps } from './CompanyStepFrame';
import { getMyCompany, saveCompanyDetails, type MyCompany } from '../companyRepository';
import { normaliseGstin, normalisePhone, validateCompanyDetails, DESCRIPTION_MAX, isValidGstinFormat, type CompanyDetailsField, type Errors } from '../validation';
import { Banner, Button, Card, StatusBadge, TextField } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { COMPANY_CONTACT_NOTICE, GSTIN_FORMAT_NOTE } from '@/shared/content/privacy';
import { colors, fontSize, lineHeight } from '@/theme/tokens';

export function CompanyDetailsStep(props: CompanyStepProps) {
  const load = useAsync(() => getMyCompany());
  if (load.status === 'loading') return <CompanyStepLoading />;
  if (load.status === 'error') return <CompanyStepError error={load.error} onRetry={load.reload} />;
  return <CompanyDetailsForm {...props} company={load.data} />;
}

function CompanyDetailsForm({ mode, onDone, onBack, company }: CompanyStepProps & { company: MyCompany | null }) {
  // Pre-filled from saved data so a returning user does not retype anything.
  const [name, setName] = useState(company?.name ?? '');
  const [gstin, setGstin] = useState(company?.gstin ?? '');
  const [email, setEmail] = useState(company?.contactEmail ?? '');
  const [phone, setPhone] = useState(company?.phone ?? '');
  const [address, setAddress] = useState(company?.addressLine ?? '');
  const [description, setDescription] = useState(company?.description ?? '');
  const [city, setCity] = useState(company?.businessCity ?? '');
  const [errors, setErrors] = useState<Errors<CompanyDetailsField>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const state = company?.verification.state ?? 'not_started';
  const locked = state === 'pending';
  const changesIdentity =
    company !== null && state !== 'not_started' && state !== 'unavailable' && (name.trim() !== company.name || normaliseGstin(gstin) !== company.gstin);
  const gstinTyped = gstin.trim().length > 0;

  // Editing a field clears its own error straight away.
  const edit = (field: CompanyDetailsField, set: (v: string) => void) => (v: string) => {
    set(v);
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const submit = async () => {
    if (busy) return;
    setFormError(null);
    const input = { name, gstin, email, phone, address, description, city };
    const found = validateCompanyDetails(input);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await saveCompanyDetails(input);
      await onDone();
    } catch (e) {
      setFormError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <CompanyStepFrame step="details" mode={mode} subtitle="Fields marked * are required." onBack={onBack}>
      <Card>
        <Banner tone="info">{COMPANY_CONTACT_NOTICE}</Banner>
        {locked ? <Banner tone="warning">Your GST verification is in progress, so the company name and GSTIN cannot be changed until it finishes.</Banner> : null}
        <TextField label="Company name" required value={name} onChangeText={edit('name', setName)} autoComplete="organization" maxLength={120} editable={!locked} error={errors.name} />
        <TextField
          label="GSTIN"
          required
          value={gstin}
          onChangeText={edit('gstin', (v) => setGstin(v.toUpperCase()))}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          textContentType="none"
          maxLength={15}
          editable={!locked}
          helper={GSTIN_FORMAT_NOTE}
          error={errors.gstin}
        />
        {gstinTyped && !errors.gstin ? (
          isValidGstinFormat(gstin) ? (
            <StatusBadge label="Format checked, not verified" tone="warning" />
          ) : (
            <Text style={styles.small}>This does not look like a GSTIN yet.</Text>
          )
        ) : null}
        <TextField
          label="Company email"
          required
          value={email}
          onChangeText={edit('email', setEmail)}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          maxLength={200}
          helper="A contact email for the company. It can differ from your login email."
          error={errors.email}
        />
        <TextField
          label="Phone number"
          required
          value={phone}
          onChangeText={edit('phone', setPhone)}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          error={errors.phone}
        />
        {phone && normalisePhone(phone) ? <Text style={styles.small}>We will store it as {normalisePhone(phone)}</Text> : null}
        <TextField label="Company address" required value={address} onChangeText={edit('address', setAddress)} autoComplete="street-address" multiline maxLength={300} helper="Private. Not shown on job cards." error={errors.address} />
        <TextField
          label="Business city"
          required
          value={city}
          onChangeText={edit('city', setCity)}
          autoComplete="off"
          maxLength={80}
          helper="City only. This is shown publicly on your company profile."
          error={errors.city}
        />
        <TextField
          label="Short company description"
          required
          value={description}
          onChangeText={edit('description', setDescription)}
          multiline
          maxLength={DESCRIPTION_MAX}
          helper={`${description.trim().length}/${DESCRIPTION_MAX}. Shown publicly to freelancers.`}
          error={errors.description}
        />
        {changesIdentity ? <Banner tone="warning">Changing the company name or GSTIN resets your verification, and you will need to verify again.</Banner> : null}
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <Button label={mode === 'onboarding' ? 'Save and continue' : 'Save'} onPress={submit} loading={busy} />
      </Card>
    </CompanyStepFrame>
  );
}

const styles = StyleSheet.create({ small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted } });

