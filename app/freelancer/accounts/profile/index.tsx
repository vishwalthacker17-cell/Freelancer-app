import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getSuggestions } from '@/features/freelancer-profile/aboutRepository';
import { Banner, Button, Card, ListGroup, ListRow, Screen } from '@/components';
import { useAsync } from '@/lib/useAsync';
import { colors, spacing, type as t } from '@/theme/tokens';

// Profile hub: every section can be edited again at any time. Missing-information reminders are a small prompt that can be
// dismissed for this visit; they are not a rating of the person.
export default function ProfileHub() {
  const router = useRouter();
  const suggestions = useAsync(() => getSuggestions());
  const [dismissed, setDismissed] = useState(false);
  const go = (path: string) => router.push(path as never);
  const sectionPath = (s: string) => (s === 'portfolio' ? '/freelancer/accounts/portfolio' : s === 'cv' ? '/freelancer/accounts/profile/cv' : `/freelancer/accounts/profile/${s}`);
  const ideas = suggestions.status === 'ready' ? suggestions.data : [];

  return (
    <Screen title="Profile" subtitle="Edit your details, work, skills, portfolio, CV and verification." width="form" actions={undefined}>
      {ideas.length > 0 && !dismissed ? (
        <Card tone="accent">
          <View style={styles.head}>
            <Text accessibilityRole="header" style={styles.title}>Ideas to complete your profile</Text>
            <Button label="Dismiss" variant="ghost" compact accessibilityLabel="Dismiss profile ideas" onPress={() => setDismissed(true)} />
          </View>
          {ideas.map((s) => (
            <View key={s.key} style={styles.idea}>
              <Text style={styles.text}>{s.text}</Text>
              <Button label="Add this" variant="secondary" accessibilityLabel={`Add this: ${s.text}`} onPress={() => go(sectionPath(s.section))} />
            </View>
          ))}
          <Text style={styles.small}>These are reminders about missing information, not a rating of your ability.</Text>
        </Card>
      ) : null}
      {suggestions.status === 'error' ? <Banner tone="info">Profile ideas are unavailable right now. Your sections below still work.</Banner> : null}

      <Banner tone="info">Your phone number, age and PAN are private. Employers never see your PAN, and see your phone number only after you apply to one of their jobs.</Banner>
      <Button label="Preview how companies see my profile" onPress={() => go('/freelancer/accounts/profile/preview')} />

      <ListGroup title="About you">
        <ListRow title="Your details" description="Name, phone, age, city and employment status." onPress={() => go('/freelancer/accounts/profile/details')} />
        <ListRow title="About you and visibility" description="Your summary and who can see your profile." onPress={() => go('/freelancer/accounts/profile/about')} />
      </ListGroup>
      <ListGroup title="Your work">
        <ListRow title="Work experience" description="Past and present work or projects." onPress={() => go('/freelancer/accounts/profile/experience')} />
        <ListRow title="Skills and sectors" description="The skills you have, grouped by sector." onPress={() => go('/freelancer/accounts/profile/skills')} />
        <ListRow title="Skill details" description="Level, years and sectors for each skill." onPress={() => go('/freelancer/accounts/profile/skill-details')} />
        <ListRow title="Interested fields" description="The kinds of work you want to see first." onPress={() => go('/freelancer/accounts/profile/interests')} />
        <ListRow title="Portfolio" description="Work samples with your contribution." onPress={() => go('/freelancer/accounts/portfolio')} />
      </ListGroup>
      <ListGroup title="Documents and verification">
        <ListRow title="CV" description="The CV companies receive when you apply." onPress={() => go('/freelancer/accounts/profile/cv')} />
        <ListRow title="PAN verification" description="Required to apply. Your PAN is never shown to companies." onPress={() => go('/freelancer/accounts/profile/verification')} />
      </ListGroup>
      <Text style={styles.small}>Skills, experience and portfolio items are self-reported (“Freelancer supplied”). They are not verified by the marketplace.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  title: { flex: 1, fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text },
  idea: { gap: spacing.sm },
  text: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.text },
  small: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
});
