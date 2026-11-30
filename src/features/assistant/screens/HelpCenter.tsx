import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { currentProvider, runWithFallback } from '../assistantProvider';
import { GUIDED_LABEL, GUIDED_NOTE, MAX_QUESTION_LENGTH, TOPIC_LABEL, entriesFor, type HelpAudience, type HelpEntry, type HelpResult, type HelpTopic } from '../helpContent';
import { Banner, Button, Card, Screen, TextField } from '@/components';
import { useAccount } from '@/features/auth';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

/**
 * Help and safety: approved FAQ text plus a question box. The box finds approved answers by keyword; it does not generate
 * text, read account data or call any AI service, and says so. If nothing matches it says that instead of guessing.
 */
export function HelpCenter() {
  const account = useAccount();
  const audience: HelpAudience = account.role === 'freelancer' ? 'freelancer' : account.role === 'company' ? 'company' : 'all';
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState<HelpResult | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [topic, setTopic] = useState<HelpTopic | null>(null);

  const ask = async () => {
    if (!question.trim()) return;
    const r = await runWithFallback(currentProvider(), (p) => p.answerHelp(question, audience));
    setResult(r.value);
    setNotice(r.notice);
    setTopic(null);
  };

  const all = entriesFor(audience);
  const topics = [...new Set(all.map((e) => e.topic))];
  const shown: HelpEntry[] = result?.kind === 'answers' ? result.entries : topic ? all.filter((e) => e.topic === topic) : [];

  return (
    <Screen title="Help and safety" subtitle="Approved answers to common questions." width="reading">
      <Card>
        <Text style={styles.small}>{`${GUIDED_LABEL}. ${GUIDED_NOTE}`}</Text>
        <TextField label="Ask a question" value={question} onChangeText={setQuestion} maxLength={MAX_QUESTION_LENGTH} placeholder="For example: what does Shortlisted mean?" returnKeyType="search" onSubmitEditing={ask} />
        <Button label="Find an answer" disabled={!question.trim()} onPress={ask} />
        {notice ? <Banner tone="info">{notice}</Banner> : null}
        {result?.kind === 'none' ? <Banner tone="warning">{result.message}</Banner> : null}
      </Card>

      <Text accessibilityRole="header" style={styles.title}>Browse topics</Text>
      <View style={styles.row}>
        {topics.map((t) => (
          <Button key={t} label={TOPIC_LABEL[t]} variant={topic === t ? 'primary' : 'secondary'} onPress={() => { setTopic(topic === t ? null : t); setResult(null); setNotice(null); }} />
        ))}
      </View>

      {shown.map((e) => (
        <Card key={e.id}>
          <Text accessibilityRole="header" style={styles.subtitle}>{e.question}</Text>
          {e.answer.map((p) => <Text key={p} style={styles.text}>{p}</Text>)}
        </Card>
      ))}

      <Card>
        <Text accessibilityRole="header" style={styles.subtitle}>Safety</Text>
        <Text style={styles.text}>Do not share your PAN, bank details or passwords in a job, a message or a file.</Text>
        <Text style={styles.text}>If a job or message looks wrong, use the Report option on it. This app does not hold or move money and does not offer payment protection.</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: fontSize.body, lineHeight: lineHeight.body, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
