import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { MATCH_DISCLAIMER, explainMatch, profileGaps, type Line, type Tone } from '../matchModel';
import { getJobMatch } from '../matchRepository';
import { Button, Card, LoadingState } from '@/components';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

// The marker is text as well as a symbol, so meaning never depends on colour or an icon alone.
const MARK: Record<Tone, { glyph: string; label: string }> = {
  positive: { glyph: '✓', label: 'Matches' },
  neutral: { glyph: '•', label: 'Note' },
  info: { glyph: 'i', label: 'Difference' },
  missing: { glyph: '?', label: 'Information missing' },
};

export function MatchLines({ lines }: { lines: Line[] }) {
  return (
    <View style={styles.block}>
      {lines.map((l, i) => (
        <View key={`${l.area}-${i}`} style={styles.line} accessible accessibilityLabel={`${MARK[l.tone].label}: ${l.text}`}>
          <Text style={styles.glyph}>{MARK[l.tone].glyph}</Text>
          <Text style={styles.text}>{l.text}</Text>
        </View>
      ))}
    </View>
  );
}

/** "Why this job" on the job page: facts about how the job lines up with what the freelancer entered. Not a score. */
export function MatchExplanation({ jobId }: { jobId: string }) {
  const router = useRouter();
  const load = useAsync(() => getJobMatch(jobId));
  if (load.status === 'loading') return <Card><LoadingState label="Checking how this job lines up with your profile" /></Card>;
  if (load.status === 'error') {
    return (
      <Card>
        <Text style={styles.title}>How this job lines up with your profile</Text>
        <Text style={styles.small}>We could not load this explanation. The job itself is not affected.</Text>
        <Button label="Try again" variant="secondary" onPress={load.reload} />
      </Card>
    );
  }
  const { match, profile } = load.data;
  const gaps = profileGaps(profile);
  return (
    <Card>
      <Text accessibilityRole="header" style={styles.title}>How this job lines up with your profile</Text>
      <MatchLines lines={explainMatch(match, profile)} />
      {gaps ? <Text style={styles.text}>{gaps}</Text> : null}
      {profile.missing.length ? <Button label="Update your profile" variant="secondary" onPress={() => router.push('/freelancer/accounts/profile' as never)} /> : null}
      <Text style={styles.small}>{MATCH_DISCLAIMER}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.xs },
  line: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  glyph: { width: 18, fontSize: fontSize.body, lineHeight: lineHeight.body, fontWeight: '700', color: colors.text },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { flex: 1, fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
