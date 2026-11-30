import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { StepError, StepFrame, StepLoading, type StepProps } from './StepFrame';
import { getMyInterestIndustryIds, listIndustries, saveMyInterestIndustries } from '../skillsRepository';
import { validateInterestSelection } from '../validation';
import { Banner, Button, Card, ChipSelect } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight } from '@/theme/tokens';

export function InterestsStep(props: StepProps) {
  const load = useAsync(async () => ({ industries: await listIndustries(), mine: await getMyInterestIndustryIds() }));
  if (load.status === 'error') return <StepError error={load.error} onRetry={load.reload} />;
  if (load.status === 'loading') return <StepLoading />;
  return <InterestsForm {...props} industries={load.data.industries} initial={load.data.mine} />;
}

function InterestsForm({ mode, onDone, onBack, industries, initial }: StepProps & { industries: { id: number; name: string }[]; initial: number[] }) {
  const [selected, setSelected] = useState<number[]>(initial);
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);
  const save = async () => {
    if (busy) return;
    const problem = validateInterestSelection(selected.length);
    setError(problem ?? undefined);
    if (problem) return;
    setBusy(true);
    setFormError(null);
    try {
      await saveMyInterestIndustries(selected);
      await onDone();
    } catch (e) {
      setFormError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <StepFrame step="interests" mode={mode} subtitle="We pre-fill your job filters with these. You can change them any time." onBack={onBack}>
      <Card>
        <ChipSelect<number>
          label="Sectors you want work in *"
          options={industries.map((i) => ({ value: i.id, label: i.name }))}
          selected={selected}
          onToggle={(id) => {
            setError(undefined);
            setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
          }}
          error={error}
        />
        <Text style={styles.small}>Your interests are private preferences; they are not shown to employers.</Text>
        {formError ? <Banner tone="error">{formError}</Banner> : null}
        <Button label={mode === 'onboarding' ? 'Save and continue' : 'Save'} onPress={save} loading={busy} />
      </Card>
    </StepFrame>
  );
}

const styles = StyleSheet.create({ small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted } });
