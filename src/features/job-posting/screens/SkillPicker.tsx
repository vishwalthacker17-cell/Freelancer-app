import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Banner, Button, ChipSelect, TextField } from '@/components';
import { suggestSkill, type Skill } from '@/features/freelancer-profile/skillsRepository';
import { toAppError } from '@/lib/errors';
import { colors, fontSize, lineHeight } from '@/theme/tokens';

/**
 * Required and preferred skills come ONLY from the controlled catalogue. A skill that is
 * not in the list can be suggested; it stays "pending moderation" and cannot be attached to a
 * job until a moderator approves it (the database enforces this too).
 */
export function SkillPicker({
  catalogue,
  industryId,
  required,
  preferred,
  onChange,
  error,
}: {
  catalogue: Skill[];
  industryId: number | null;
  required: string[];
  preferred: string[];
  onChange: (next: { required: string[]; preferred: string[] }) => void;
  error?: string;
}) {
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [suggestion, setSuggestion] = useState('');
  const [note, setNote] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const active = catalogue.filter((s) => !s.pending); // pending suggestions cannot be attached
  const q = query.trim().toLowerCase();
  const visible = (selected: string[], exclude: string[]) =>
    active
      .filter((s) => !exclude.includes(s.id))
      .filter((s) => selected.includes(s.id) || (q ? s.name.toLowerCase().includes(q) : showAll || industryId === null || s.industryId === industryId))
      .map((s) => ({ value: s.id, label: s.name }));

  const toggle = (list: 'required' | 'preferred', id: string) => {
    const cur = list === 'required' ? required : preferred;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    onChange(list === 'required' ? { required: next, preferred } : { required, preferred: next });
  };

  const suggest = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      await suggestSkill(suggestion, industryId);
      setNote({ tone: 'success', text: 'Suggested. A moderator must approve it before it can be used on a job. Choose from the list for now.' });
      setSuggestion('');
    } catch (e) {
      setNote({ tone: 'error', text: toAppError(e).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <TextField label="Search skills" value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} helper="Skills for your industry are listed first. Search or show all to see more." />
      {!q ? <Button label={showAll ? 'Show only my industry' : 'Show all skills'} variant="secondary" onPress={() => setShowAll((v) => !v)} /> : null}
      <ChipSelect<string> label="Required skills *" options={visible(required, preferred)} selected={required} onToggle={(id) => toggle('required', id)} error={error} />
      <ChipSelect<string> label="Preferred skills (optional)" options={visible(preferred, required)} selected={preferred} onToggle={(id) => toggle('preferred', id)} />
      <TextField label="Suggest a missing skill (optional)" value={suggestion} onChangeText={setSuggestion} maxLength={60} helper="It will be reviewed by a moderator before anyone can pick it." />
      {suggestion.trim() ? <Button label="Send suggestion" variant="secondary" onPress={suggest} loading={busy} /> : null}
      {note ? <Banner tone={note.tone}>{note.text}</Banner> : null}
      <Text style={styles.small}>Only skills from the list can be used on a job, so freelancers can find your job reliably.</Text>
    </>
  );
}

const styles = StyleSheet.create({ small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted } });
