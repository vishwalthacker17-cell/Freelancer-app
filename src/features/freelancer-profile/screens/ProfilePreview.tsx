import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { FREELANCER_SUPPLIED, SectionFrame, SuppliedNote } from './ProfileParts';
import { StepError, StepLoading } from './StepFrame';
import { getMyProfilePreview, type PublicProfile } from '../previewRepository';
import { Banner, Button, Card, EmptyState } from '@/components';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

const range = (start: string, end: string, current = false) => `${start || '?'} to ${current ? 'present' : end || '?'}`;

/**
 * "How companies see my profile": rendered from the server-built public view, so it
 * shows exactly what a company with access can read (and nothing private: no email,
 * phone, age, PAN or CV).
 */
export function ProfilePreview() {
  const router = useRouter();
  const load = useAsync(() => getMyProfilePreview());
  if (load.status === 'loading') return <StepLoading />;
  if (load.status === 'error') return <StepError error={load.error} onRetry={load.reload} />;
  const p: PublicProfile = load.data;
  return (
    <SectionFrame title="Profile preview" subtitle="This is what a company with access can see.">
      {p.visibleToCompanies ? (
        <Banner tone="success">Companies browsing profiles can see this.</Banner>
      ) : (
        <Banner tone="info">Right now companies do not see your profile unless you apply to their job. You can change that in About you.</Banner>
      )}
      <SuppliedNote />
      <Card>
        <Text style={styles.name}>{p.displayName}</Text>
        {p.headline ? <Text style={styles.text}>{p.headline}</Text> : null}
        <Text style={styles.small}>{[p.city, p.employmentStatus].filter(Boolean).join(' · ')}</Text>
        {p.availability ? <Text style={styles.small}>{`Availability: ${p.availability}`}</Text> : null}
        {p.summary ? <Text style={styles.text}>{p.summary}</Text> : null}
        {p.experienceSummary && p.experienceSummary !== 'No work experience yet' ? <Text style={styles.text}>{p.experienceSummary}</Text> : null}
      </Card>

      <Card>
        <Text style={styles.title}>Skills</Text>
        {p.skills.length === 0 ? <Text style={styles.small}>No skills shown.</Text> : null}
        {p.skills.map((s) => (
          <Text key={s.name} style={styles.text}>
            {s.name}
            {s.level ? ` · ${s.level} (self-assessed)` : ''}
            {s.years !== null ? ` · ${s.years} yr` : ''}
            {s.sectors.length ? ` · used in ${s.sectors.join(', ')}` : ''}
          </Text>
        ))}
      </Card>

      <Card>
        <Text style={styles.title}>Experience</Text>
        {p.experience.length === 0 ? <Text style={styles.small}>No experience entries are visible to companies. Each entry has its own visibility.</Text> : null}
        {p.experience.map((e, i) => (
          <View key={`${e.title}-${i}`} style={styles.block}>
            <Text style={styles.text}>{e.title}</Text>
            <Text style={styles.small}>{`${e.organisation ? `${e.organisation} · ` : ''}${range(e.start, e.end, e.isCurrent)} · ${FREELANCER_SUPPLIED}`}</Text>
            {e.description ? <Text style={styles.text}>{e.description}</Text> : null}
            {e.responsibilities ? <Text style={styles.text}>{`Responsibilities: ${e.responsibilities}`}</Text> : null}
            {e.outcomes ? <Text style={styles.text}>{`Outcomes: ${e.outcomes}`}</Text> : null}
          </View>
        ))}
      </Card>

      <Card>
        <Text style={styles.title}>Portfolio</Text>
        {p.portfolio.length === 0 ? (
          <EmptyState message="No work samples are visible to companies yet. Samples are private until you choose to share them." actionLabel="Go to portfolio" onAction={() => router.push('/freelancer/accounts/portfolio' as never)} />
        ) : null}
        {p.portfolio.map((it) => (
          <View key={it.id} style={styles.block}>
            <Text style={styles.text}>{it.title}</Text>
            <Text style={styles.small}>{`Portfolio work sample · ${FREELANCER_SUPPLIED}${it.isRedacted ? ' · Client details redacted' : ''}`}</Text>
            <Text style={styles.text}>{it.summary}</Text>
            <Text style={styles.text}>{`Role: ${it.contributionRole}`}</Text>
            {it.problemBrief ? <Text style={styles.text}>{`Brief: ${it.problemBrief}`}</Text> : null}
            {it.deliverables ? <Text style={styles.text}>{`Delivered: ${it.deliverables}`}</Text> : null}
            {it.tools.length ? <Text style={styles.small}>{`Tools: ${it.tools.join(', ')}`}</Text> : null}
            {it.skills.length ? <Text style={styles.small}>{`Skills: ${it.skills.join(', ')}`}</Text> : null}
            {it.periodStart || it.periodEnd ? <Text style={styles.small}>{range(it.periodStart, it.periodEnd)}</Text> : null}
            {it.outcome ? <Text style={styles.text}>{`Outcome (stated by the freelancer): ${it.outcome}`}</Text> : null}
            {it.publicUrl ? <Text style={styles.small}>{`Link: ${it.publicUrl}`}</Text> : null}
            {it.mediaCount ? <Text style={styles.small}>{`${it.mediaCount} preview file${it.mediaCount === 1 ? '' : 's'}`}</Text> : null}
          </View>
        ))}
      </Card>
      <Button label="Edit portfolio" variant="secondary" onPress={() => router.push('/freelancer/accounts/portfolio' as never)} />
    </SectionFrame>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: fontSize.title, lineHeight: lineHeight.title, fontWeight: '700', color: colors.text },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
  block: { gap: spacing.xs },
});
