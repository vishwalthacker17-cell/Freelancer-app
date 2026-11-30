import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { PROJECT_STATE_LABEL, type ProjectListItem } from '../workroomModel';
import { listMyProjects } from '../workroomRepository';
import { STATE_TONE } from './WorkroomParts';
import { Button, Card, EmptyState, ErrorState, Icon, LoadingState, ResponsiveGrid, Screen, StatusBadge } from '@/components';
import { useAsync } from '@/lib/useAsync';
import { colors, spacing, type as t } from '@/theme/tokens';

type Role = 'freelancer' | 'company';

const COPY: Record<Role, { subtitle: string; empty: string; action: string; route: string }> = {
  freelancer: {
    subtitle: 'Work you were hired for. Open a project to see tasks, files, deliverables and the discussion.',
    empty: 'When a company hires you, the project and its workroom appear here.',
    action: 'Find jobs',
    route: '/freelancer/home',
  },
  company: {
    subtitle: 'Projects created when you hired a freelancer. Open one to manage tasks, files and deliverables.',
    empty: 'When you hire an applicant, a project is created and appears here.',
    action: 'Go to your job posts',
    route: '/company/home',
  },
};

const shortDate = (iso: string | null) => (iso ? iso.slice(0, 10) : 'Not set');

/**
 * Projects page for both roles: a list over the existing projects table (visible only to the two project members by
 * the database policy) that opens the existing workroom at /projects/[projectId]. No new project system.
 */
export function ProjectsListScreen({ role }: { role: Role }) {
  const router = useRouter();
  const load = useAsync(listMyProjects);
  const copy = COPY[role];
  return (
    <Screen title="Projects" subtitle={copy.subtitle} width="wide">
      {load.status === 'loading' ? <LoadingState label="Loading projects" /> : null}
      {load.status === 'error' ? <ErrorState kind={load.error.kind} onRetry={load.reload} /> : null}
      {load.status === 'ready' && load.data.length === 0 ? (
        <Card padding="lg">
          <EmptyState icon="projects" title="No projects yet" message={copy.empty} actionLabel={copy.action} onAction={() => router.navigate(copy.route as never)} />
        </Card>
      ) : null}
      {load.status === 'ready' && load.data.length > 0 ? (
        <ResponsiveGrid minColumnWidth={320}>
          {load.data.map((p) => <ProjectCard key={p.id} p={p} onOpen={() => router.push(`/projects/${p.id}` as never)} />)}
        </ResponsiveGrid>
      ) : null}
    </Screen>
  );
}

function ProjectCard({ p, onOpen }: { p: ProjectListItem; onOpen: () => void }) {
  return (
    <Card padding="lg">
      <View style={styles.head}>
        <View style={styles.iconTile}>
          <Icon name="projects" color={colors.tealOnTint} />
        </View>
        <Text style={styles.title} numberOfLines={2}>{p.title}</Text>
      </View>
      <StatusBadge label={PROJECT_STATE_LABEL[p.state]} tone={STATE_TONE[p.state]} />
      <View style={styles.meta}>
        <Text style={styles.metaText}>{`Start: ${shortDate(p.startDate)}`}</Text>
        <Text style={styles.metaText}>{`Due: ${shortDate(p.dueDate)}`}</Text>
      </View>
      <Button label="Open workroom" variant="subtle" icon="forward" iconPosition="end" accessibilityLabel={`Open workroom: ${p.title}`} onPress={onOpen} />
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  iconTile: { width: 40, height: 40, borderRadius: 10, backgroundColor: colors.tealTint, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  metaText: { fontSize: t.caption.size + 1, lineHeight: t.caption.line + 2, color: colors.textMuted },
});
