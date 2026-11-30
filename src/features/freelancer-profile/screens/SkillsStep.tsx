import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { StepError, StepFrame, StepLoading, type StepProps } from './StepFrame';
import { getMySkillIds, listIndustries, listSkills, saveMySkills, suggestSkill, type Industry, type Skill } from '../skillsRepository';
import { validateSkillSelection } from '../validation';
import { Banner, Button, Card, ChipSelect, TextField } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight } from '@/theme/tokens';

type SkillsData = { skills: Skill[]; industries: Industry[]; mine: string[] };

export function SkillsStep(props: StepProps) {
  const load = useAsync<SkillsData>(async () => ({
    skills: await listSkills(),
    industries: await listIndustries(),
    mine: await getMySkillIds(),
  }));
  if (load.status === 'error') return <StepError error={load.error} onRetry={load.reload} />;
  if (load.status === 'loading') return <StepLoading />;
  return <SkillsForm {...props} data={load.data} />;
}

function SkillsForm({ mode, onDone, onBack, data }: StepProps & { data: SkillsData }) {
  const [selected, setSelected] = useState<string[]>(data.mine);
  const [extra, setExtra] = useState<Skill[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);

  const all = useMemo(() => [...data.skills, ...extra], [data.skills, extra]);
  const q = query.trim().toLowerCase();
  const visible = all.filter((s) => !q || s.name.toLowerCase().includes(q));
  const exact = all.some((s) => s.name.toLowerCase() === q);

  const industryName = (id: number | null) => data.industries.find((i) => i.id === id)?.name ?? 'Other';
  const groups = [...new Set(visible.map((s) => industryName(s.industryId)))];

  const toggle = (id: string) => {
    setError(undefined);
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  const addSuggestion = async () => {
    setFormError(null);
    try {
      const s = await suggestSkill(query, null);
      setExtra((e) => [...e, s]);
      setSelected((cur) => [...cur, s.id]);
      setQuery('');
    } catch (e) {
      setFormError(toAppError(e).message);
    }
  };

  const save = async () => {
    if (busy) return;
    const problem = validateSkillSelection(selected.length);
    setError(problem ?? undefined);
    if (problem) return;
    setBusy(true);
    setFormError(null);
    try {
      await saveMySkills(selected);
      await onDone();
    } catch (e) {
      setFormError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <StepFrame step="skills" mode={mode} subtitle="Choose the skills you have. They are grouped by sector." onBack={onBack}>
      <Card>
        <TextField label="Search skills" value={query} onChangeText={setQuery} autoCapitalize="none" />
        {groups.map((g) => (
          <ChipSelect<string>
            key={g}
            label={g}
            options={visible.filter((s) => industryName(s.industryId) === g).map((s) => ({ value: s.id, label: s.name, hint: s.pending ? 'pending review' : undefined }))}
            selected={selected}
            onToggle={toggle}
          />
        ))}
        {visible.length === 0 ? <Text style={styles.small}>No skill matches “{query}”.</Text> : null}
        {q && !exact ? <Button label={`Suggest “${query.trim()}” as a new skill`} variant="secondary" onPress={addSuggestion} /> : null}
        <Text style={styles.small}>New skills are reviewed before they appear for everyone. Skills are self-reported and are not verified.</Text>
        {error ? <Banner tone="error">{error}</Banner> : null}
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <Text style={styles.small}>{selected.length} selected</Text>
        <Button label={mode === 'onboarding' ? 'Save and continue' : 'Save'} onPress={save} loading={busy} />
      </Card>
    </StepFrame>
  );
}

const styles = StyleSheet.create({ small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted } });
