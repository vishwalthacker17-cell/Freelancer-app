import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { CompanyStepError, CompanyStepFrame, CompanyStepLoading, type CompanyStepProps } from './CompanyStepFrame';
import { getMyCompany, logoUrl, removeLogo, saveCompanyProfile, uploadLogo, type MyCompany } from '../companyRepository';
import { MAX_SOCIAL_LINKS, SIZE_OPTIONS, validateCompanyProfile, type CompanyProfileField, type Errors } from '../validation';
import { listIndustries } from '@/features/freelancer-profile/skillsRepository';
import { Banner, Button, Card, ChoiceGroup, TextField } from '@/components';
import { AppError, toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import type { CompanySize } from '@/lib/supabase/database.types';
import { colors, fontSize, lineHeight, radius, spacing } from '@/theme/tokens';

/** Optional public profile fields. Everything here can be skipped and added later. */
export function CompanyProfileStep(props: CompanyStepProps) {
  const load = useAsync(async () => ({ company: await getMyCompany(), industries: await listIndustries() }));
  if (load.status === 'loading') return <CompanyStepLoading />;
  if (load.status === 'error') return <CompanyStepError error={load.error} onRetry={load.reload} />;
  if (!load.data.company) {
    return (
      <CompanyStepFrame step="profile" mode={props.mode} onBack={props.onBack}>
        <Banner tone="info">Add your company details first.</Banner>
      </CompanyStepFrame>
    );
  }
  return <CompanyProfileForm {...props} company={load.data.company} industries={load.data.industries} />;
}

const NONE = 'none';

function CompanyProfileForm({ mode, onDone, onBack, company, industries }: CompanyStepProps & { company: MyCompany; industries: { id: number; name: string }[] }) {
  const [industry, setIndustry] = useState<string>(company.industryId === null ? NONE : String(company.industryId));
  const [size, setSize] = useState<CompanySize | 'none'>(company.sizeBand ?? 'none');
  const [website, setWebsite] = useState(company.website);
  const [links, setLinks] = useState<string[]>(company.socialLinks.length ? company.socialLinks : ['']);
  const [logo, setLogo] = useState<string | null>(company.logoPath);
  const [errors, setErrors] = useState<Errors<CompanyProfileField>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [logoMessage, setLogoMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const save = async () => {
    if (busy) return;
    setFormError(null);
    const input = { industryId: industry === NONE ? null : Number(industry), website, socialLinks: links, sizeBand: size === 'none' ? null : size };
    const found = validateCompanyProfile(input);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      await saveCompanyProfile(company.id, input);
      await onDone();
    } catch (e) {
      setFormError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const chooseLogo = async () => {
    setLogoMessage(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['image/png', 'image/jpeg', 'image/webp'], copyToCacheDirectory: true, multiple: false });
      if (result.canceled || !result.assets[0]) return;
      const a = result.assets[0];
      const path = await uploadLogo(company.id, { uri: a.uri, name: a.name, size: a.size ?? null, webFile: a.file });
      if (mounted.current) setLogo(path);
    } catch (e) {
      if (mounted.current) setLogoMessage(e instanceof AppError ? e.message : toAppError(e).message);
    }
  };
  const clearLogo = async () => {
    setLogoMessage(null);
    try {
      await removeLogo(company.id);
      if (mounted.current) setLogo(null);
    } catch (e) {
      if (mounted.current) setLogoMessage(toAppError(e).message);
    }
  };

  const url = logoUrl(logo);
  const setLink = (i: number, v: string) => setLinks((l) => l.map((x, j) => (j === i ? v : x)));

  return (
    <CompanyStepFrame step="profile" mode={mode} subtitle="Everything on this page is optional. It helps freelancers recognise your company." onBack={onBack}>
      <Card>
        <Banner tone="info">Optional. You can skip this and add it later from your company profile. This information is shown publicly.</Banner>
        <ChoiceGroup<string>
          label="Industry / category (optional)"
          value={industry}
          onChange={setIndustry}
          options={[{ value: NONE, label: 'Not specified' }, ...industries.map((i) => ({ value: String(i.id), label: i.name }))]}
        />
        <ChoiceGroup<CompanySize | 'none'>
          label="Company size / stage (optional)"
          value={size}
          onChange={setSize}
          options={[{ value: 'none', label: 'Not specified' }, ...SIZE_OPTIONS]}
        />
        <TextField
          label="Website (optional)"
          value={website}
          onChangeText={setWebsite}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="https://"
          maxLength={300}
          helper="Your official website, starting with https://"
          error={errors.website}
        />
        {links.map((l, i) => (
          <TextField
            key={i}
            label={`Official social link ${i + 1} (optional)`}
            value={l}
            onChangeText={(v) => setLink(i, v)}
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="https://"
            maxLength={300}
          />
        ))}
        {errors.socialLinks ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {errors.socialLinks}
          </Text>
        ) : null}
        {links.length < MAX_SOCIAL_LINKS ? <Button label="Add another link" variant="secondary" onPress={() => setLinks((l) => [...l, ''])} /> : null}

        <View style={styles.logoBlock}>
          <Text style={styles.label}>Logo (optional)</Text>
          {url ? <Image source={{ uri: url }} accessibilityLabel="Your company logo" style={styles.logo} /> : <Text style={styles.small}>No logo yet.</Text>}
          <Text style={styles.small}>PNG, JPG or WEBP, up to 1 MB. Logos are public.</Text>
          <Button label={url ? 'Replace logo' : 'Choose logo'} variant="secondary" onPress={chooseLogo} />
          {url ? <Button label="Remove logo" variant="secondary" onPress={clearLogo} /> : null}
          {logoMessage ? <Banner tone="error">{logoMessage}</Banner> : null}
        </View>

        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <Button label={mode === 'onboarding' ? 'Save and continue' : 'Save'} onPress={save} loading={busy} />
        {mode === 'onboarding' ? <Button label="Skip for now" variant="secondary" onPress={() => onDone()} /> : null}
      </Card>
    </CompanyStepFrame>
  );
}

const styles = StyleSheet.create({
  logoBlock: { gap: spacing.xs },
  label: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, fontWeight: '600', color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  error: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.danger },
  logo: { width: 96, height: 96, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
});
