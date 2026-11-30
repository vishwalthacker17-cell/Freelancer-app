import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { projectsFromOffers } from '../applyModel';
import { listMyOffers } from '../applyRepository';
import { Button, Card } from '@/components';
import { colors, spacing, type as t } from '@/theme/tokens';

type ProjectLink = ReturnType<typeof projectsFromOffers>[number];

/**
 * "Your projects" on the freelancer's Home (usability test, Prompt 32: a hired freelancer could not find the workroom;
 * it was only reachable from Job Offers > Open project). Shows nothing while loading, on error, or with no project.
 * Reads the same list as Job Offers (first page), so it adds no new data access.
 */
export function MyProjectsCard() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectLink[]>([]);
  useEffect(() => {
    let alive = true;
    listMyOffers(0)
      .then((list) => alive && setProjects(projectsFromOffers(list.items)))
      .catch(() => undefined); // a shortcut only; Job Offers still lists every project
    return () => {
      alive = false;
    };
  }, []);
  if (projects.length === 0) return null;
  return (
    <Card>
      <Text style={styles.title}>Your projects</Text>
      {projects.map((p) => (
        <View key={p.projectId} style={styles.row}>
          <View style={styles.grow}>
            <Text style={styles.name}>{p.jobTitle}</Text>
            <Text style={styles.small}>{p.companyName}</Text>
          </View>
          <Button label="Open workroom" variant="secondary" accessibilityLabel={`Open workroom: ${p.jobTitle}`} onPress={() => router.push(`/projects/${p.projectId}` as never)} />
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: t.subtitle.weight, color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  grow: { flexGrow: 1, flexShrink: 1, minWidth: 180 },
  name: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.text, fontWeight: '600' },
  small: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
});
