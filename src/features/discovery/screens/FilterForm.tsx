import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import {
  NEAR_ME,
  POSTED_OPTIONS,
  removeIndustry,
  validateFilters,
  type JobFilters,
  type JobSort,
  type Lookups,
  type PostedWithin,
} from '../jobFilters';
import { Banner, Button, Card, Checkbox, ChipSelect, ChoiceGroup, TextField } from '@/components';
import { EXPERIENCE_OPTIONS, JOB_TYPE_OPTIONS, PAY_TYPE_OPTIONS, type ExperienceLevel, type JobType, type PayType } from '@/features/job-posting/jobModel';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/**
 * All PRD filters. Used inline on desktop and inside the bottom sheet on phones/tablets.
 * Pay amounts need a pay type (different pay types are never compared); Near me and Nearest
 * are shown disabled with the real reason; no location is ever requested.
 */
export function FilterForm({ value, onChange, lookups }: { value: JobFilters; onChange: (next: JobFilters) => void; lookups: Lookups }) {
  const [roleQuery, setRoleQuery] = useState('');
  const errors = validateFilters(value);
  const set = (patch: Partial<JobFilters>) => onChange({ ...value, ...patch });
  const roleOptions = lookups.roles
    .filter((r) => value.industryIds.includes(r.industryId))
    .filter((r) => value.roleIds.includes(r.id) || !roleQuery.trim() || r.name.toLowerCase().includes(roleQuery.trim().toLowerCase()))
    .map((r) => ({ value: r.id, label: r.name }));

  return (
    <View style={styles.form}>
      <ChipSelect<number>
        label="Industry"
        options={lookups.industries.map((i) => ({ value: i.id, label: i.name }))}
        selected={value.industryIds}
        onToggle={(id) => onChange(value.industryIds.includes(id) ? removeIndustry(value, id, lookups.roles) : { ...value, industryIds: [...value.industryIds, id] })}
      />

      {value.industryIds.length === 0 ? (
        <Text style={styles.small}>Choose an industry to pick roles.</Text>
      ) : (
        <>
          <TextField label="Search roles" value={roleQuery} onChangeText={setRoleQuery} autoCapitalize="none" autoCorrect={false} />
          <ChipSelect<number> label="Job role" options={roleOptions} selected={value.roleIds} onToggle={(id) => set({ roleIds: toggle(value.roleIds, id) })} />
        </>
      )}

      <Card>
        <Text style={styles.heading}>Pay</Text>
        <ChoiceGroup<string>
          label="Pay type"
          value={value.payType ?? 'any'}
          onChange={(v) => set(v === 'any' ? { payType: null, payMin: '', payMax: '', sort: value.sort === 'highest_pay' ? 'newest' : value.sort } : { payType: v as PayType })}
          options={[{ value: 'any', label: 'Any' }, ...PAY_TYPE_OPTIONS]}
          error={errors.payType}
        />
        {/* Usability test (Prompt 32): people typed a budget into the locked boxes and nothing happened. Say why, at the box. */}
        <TextField label="Lowest pay (₹)" value={value.payMin} onChangeText={(v) => set({ payMin: v })} keyboardType="decimal-pad" maxLength={14} error={errors.payMin} editable={value.payType !== null}
          helper={value.payType === null ? 'Choose a pay type above first, then enter an amount.' : undefined} />
        <TextField label="Highest pay (₹)" value={value.payMax} onChangeText={(v) => set({ payMax: v })} keyboardType="decimal-pad" maxLength={14} error={errors.payMax} editable={value.payType !== null}
          helper={value.payType === null ? 'Choose a pay type above first, then enter an amount.' : undefined} />
        <Text style={styles.small}>Amounts apply to the chosen pay type only. Per-project, hourly and monthly pay are never compared with each other. A job with a pay range is shown when any part of its range falls between your lowest and highest amounts.</Text>
      </Card>

      <Card>
        <Text style={styles.heading}>Location</Text>
        <TextField label="City" value={value.city} onChangeText={(v) => set({ city: v })} autoCapitalize="words" maxLength={80} editable={!value.remoteOnly} error={errors.city} />
        <Checkbox label="Remote only" checked={value.remoteOnly} onChange={(v) => set({ remoteOnly: v, city: v ? '' : value.city })} />
        <View style={styles.row} accessibilityLabel="Near me distance (not available yet)">
          {NEAR_ME.radiiKm.map((km) => (
            <Button key={km} label={`${km} km`} variant="secondary" disabled onPress={() => undefined} accessibilityLabel={`Near me ${km} km (not available yet)`} />
          ))}
        </View>
        <Banner tone="info">{`Near me is not available yet. ${NEAR_ME.reason}`}</Banner>
      </Card>

      <ChipSelect<JobType> label="Job type" options={JOB_TYPE_OPTIONS} selected={value.jobTypes} onToggle={(v) => set({ jobTypes: toggle(value.jobTypes, v) })} />
      <ChipSelect<ExperienceLevel> label="Experience" options={EXPERIENCE_OPTIONS} selected={value.levels} onToggle={(v) => set({ levels: toggle(value.levels, v) })} />
      <ChoiceGroup<string>
        label="Date posted"
        value={String(value.postedWithin ?? 'any')}
        onChange={(v) => set({ postedWithin: v === 'any' ? null : (Number(v) as PostedWithin) })}
        options={POSTED_OPTIONS.map((o) => ({ value: String(o.value ?? 'any'), label: o.label }))}
      />

      <Card>
        <Text style={styles.heading}>Sort</Text>
        <View style={styles.row}>
          <Button label="Newest" variant={value.sort === 'newest' ? 'primary' : 'secondary'} onPress={() => set({ sort: 'newest' as JobSort })} />
          <Button label="Highest pay" variant={value.sort === 'highest_pay' ? 'primary' : 'secondary'} disabled={value.payType === null} onPress={() => set({ sort: 'highest_pay' as JobSort })} />
          <Button label="Nearest" variant="secondary" disabled onPress={() => undefined} accessibilityLabel="Nearest (not available yet)" />
        </View>
        {value.payType === null ? <Text style={styles.small}>Highest pay is available once you choose a pay type, because different pay types cannot be compared.</Text> : null}
        <Text style={styles.small}>{`Nearest is not available yet. ${NEAR_ME.nearestSortReason}`}</Text>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  heading: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
