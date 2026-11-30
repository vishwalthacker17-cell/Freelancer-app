import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { SectionFrame, SuppliedNote, useMountedRef } from './ProfileParts';
import { StepError, StepLoading } from './StepFrame';
import { listMySkillDetails, saveSkillDetail, type SkillDetail } from '../skillDetailsRepository';
import { listIndustries, type Industry } from '../skillsRepository';
import { MAX_SECTORS_PER_SKILL, SKILL_LEVELS, validateSkillDetail } from '../validation';
import { Banner, Button, Card, ChipSelect, ChoiceGroup, EmptyState, TextField } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import type { SkillLevel } from '@/lib/supabase/database.types';
import { useRouter } from 'expo-router';
import { colors, fontSize, lineHeight } from '@/theme/tokens';

/** For each chosen skill: level (self-assessed), years, and the sectors where it is used. */
export function SkillDetailsSection() {
  const load = useAsync(async () => ({ skills: await listMySkillDetails(), industries: await listIndustries() }));
  const router = useRouter();
  if (load.status === 'loading') return <StepLoading />;
  if (load.status === 'error') return <StepError error={load.error} onRetry={load.reload} />;
  const { skills, industries } = load.data;
  return (
    <SectionFrame title="Skill details" subtitle="Say how well you know each skill and where you have used it.">
      <SuppliedNote />
      {skills.length === 0 ? (
        <EmptyState message="You have not chosen any skills yet." actionLabel="Choose skills" onAction={() => router.push('/freelancer/accounts/profile/skills' as never)} />
      ) : (
        skills.map((s) => <SkillCard key={s.skillId} skill={s} industries={industries} />)
      )}
    </SectionFrame>
  );
}

function SkillCard({ skill, industries }: { skill: SkillDetail; industries: Industry[] }) {
  const [level, setLevel] = useState<SkillLevel | null>(skill.level);
  const [years, setYears] = useState(skill.years);
  const [sectors, setSectors] = useState<number[]>(skill.sectorIds);
  const [errors, setErrors] = useState<{ years?: string; sectors?: string }>({});
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useMountedRef();

  const save = async () => {
    if (busy) return;
    const found = validateSkillDetail({ years, sectorCount: sectors.length });
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setMessage(null);
    try {
      await saveSkillDetail(skill.skillId, { level, years, sectorIds: sectors });
      if (mounted.current) setMessage({ tone: 'success', text: 'Saved.' });
    } catch (e) {
      if (mounted.current) setMessage({ tone: 'error', text: toAppError(e).message });
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const toggle = (id: number) => {
    setSectors((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    setMessage(null);
  };

  return (
    <Card>
      <Text style={styles.title}>{skill.name}</Text>
      {skill.pending ? <Text style={styles.small}>Suggested by you. It is not shown on your profile until it is reviewed.</Text> : null}
      <ChoiceGroup<SkillLevel> label="Your level (self-assessed)" value={level} onChange={(v) => { setLevel(v); setMessage(null); }} options={SKILL_LEVELS} />
      <TextField label={`Years of experience with ${skill.name} (optional)`} value={years} onChangeText={(v) => { setYears(v); setMessage(null); }} keyboardType="decimal-pad" maxLength={4} error={errors.years} />
      <ChipSelect<number>
        label={`Sectors where you use ${skill.name} (up to ${MAX_SECTORS_PER_SKILL})`}
        options={industries.map((i) => ({ value: i.id, label: i.name }))}
        selected={sectors}
        onToggle={toggle}
        error={errors.sectors}
      />
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
      <Button label="Save" onPress={save} loading={busy} />
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
