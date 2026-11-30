import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActivityLine } from './ActivityScreen';
import { WorkroomData, Section, shortDate, useAction, wr } from './WorkroomParts';
import { getOverview, setProjectState, updateProjectDates } from '../workroomRepository';
import { PROJECT_STATE_LABEL, isValidDate, nextActionInfo, type Overview, type ProjectState } from '../workroomModel';
import { Banner, Button, Card, Icon, ListRow, ProgressBar, SplitLayout, TextField } from '@/components';
import { colors, radius, spacing, type as t } from '@/theme/tokens';
import { ReportAction } from '@/features/reports/screens/ReportForm';

const STATE_VERB: Record<ProjectState, string> = {
  setup: 'Back to setup', active: 'Activate', in_review: 'Move to review', revision_requested: 'Request revision', completed: 'Mark completed', cancelled: 'Cancel project',
};
const STATE_WARNING: Partial<Record<ProjectState, string>> = {
  active: 'This tells the freelancer the project has started.',
  completed: 'The project becomes read-only for both sides. Nothing can be edited or uploaded afterwards. This cannot be undone.',
  cancelled: 'The project becomes read-only for both sides and the freelancer is told it was cancelled. This cannot be undone.',
};

export function OverviewScreen({ projectId }: { projectId: string }) {
  return (
    <WorkroomData projectId={projectId} title="Overview" loader={getOverview}>
      {({ o, reload }) => <Body o={o} reload={reload} />}
    </WorkroomData>
  );
}

function Body({ o, reload }: { o: Overview; reload: () => void }) {
  const router = useRouter();
  const p = o.progress;
  const next = nextActionInfo(o.nextAction);
  const base = `/projects/${o.project.id}`;
  // Only real, non-zero counts become attention items; each one opens the tab where it can be dealt with.
  const attention = [
    p.deliverablesWaiting > 0 ? { key: 'review', tab: 'deliverables', title: `${p.deliverablesWaiting} ${p.deliverablesWaiting === 1 ? 'deliverable is' : 'deliverables are'} waiting for review`, description: o.viewer.role === 'company' ? 'Approve it or request changes.' : 'The company has not reviewed it yet.' } : null,
    p.overdueTasks > 0 ? { key: 'overdue', tab: 'tasks', title: `${p.overdueTasks} overdue ${p.overdueTasks === 1 ? 'task' : 'tasks'}`, description: 'Past their due date and not done.' } : null,
    p.milestonesOverdue > 0 ? { key: 'ms-over', tab: 'milestones', title: `${p.milestonesOverdue} overdue ${p.milestonesOverdue === 1 ? 'milestone' : 'milestones'}`, description: 'Past their due date.' } : null,
    p.milestonesDueSoon > 0 ? { key: 'ms-soon', tab: 'milestones', title: `${p.milestonesDueSoon} ${p.milestonesDueSoon === 1 ? 'milestone' : 'milestones'} due in the next 7 days`, description: 'Check what is still open.' } : null,
  ].filter((x): x is { key: string; tab: string; title: string; description: string } => x !== null);
  const done = p.tasksTotal - p.openTasks;
  const aside = (
    <>
      <Section title="Project">
        <Fact icon="company" label="Company" value={o.parties.company} />
        <Fact icon="account" label="Freelancer" value={o.parties.freelancer} />
        <Fact icon="activity" label="Status" value={PROJECT_STATE_LABEL[o.project.state]} />
        <Fact icon="calendar" label="Start date" value={shortDate(o.project.startDate)} />
        <Fact icon="clock" label="Due date" value={shortDate(o.project.dueDate)} />
        {o.project.state === 'cancelled' && o.project.cancelReason ? <Text style={wr.text}>{`Cancellation reason: ${o.project.cancelReason}`}</Text> : null}
        {o.viewer.canManage ? <DatesToggle o={o} reload={reload} /> : null}
      </Section>

      <Section title="Recent activity">
        {o.recent.length === 0 ? <Text style={wr.small}>Nothing has happened yet.</Text> : (
          <View style={styles.timeline}>
            {o.recent.map((a, i) => (
              <View key={`${a.at}-${i}`} style={styles.tlItem}>
                <View style={styles.tlRail}>
                  <View style={[styles.tlDot, i === 0 && styles.tlDotOn]} />
                  {i < o.recent.length - 1 ? <View style={styles.tlLine} /> : null}
                </View>
                <View style={styles.tlBody}><ActivityLine a={a} /></View>
              </View>
            ))}
          </View>
        )}
        <Button label="See all activity" variant="ghost" onPress={() => router.push(`${base}/activity` as never)} />
      </Section>
    </>
  );
  return (
    <SplitLayout aside={aside}>
      <Card tone="accent">
        <View style={styles.nextHead}>
          <View style={styles.nextIcon}><Icon name="attention" size={18} color={colors.onAccent} /></View>
          <Text accessibilityRole="header" style={wr.bold}>Your next step</Text>
        </View>
        <Text style={wr.text}>{next.label}</Text>
        {next.tab ? <Button label={next.label} onPress={() => router.push(`${base}/${next.tab}` as never)} /> : null}
        {next.confirm === 'activate' && o.viewer.canManage ? <StateControls o={o} reload={reload} only={['active']} /> : null}
      </Card>

      <Section title="What needs attention" note="Counts from this project's own tasks, milestones and deliverables. Nothing here is estimated.">
        {p.tasksTotal > 0 ? (
          <View style={styles.progressHead}>
            <Text style={styles.big}>{`${done}/${p.tasksTotal}`}</Text>
            <Text style={wr.small}>{p.tasksTotal === 1 ? 'task done' : 'tasks done'}</Text>
          </View>
        ) : null}
        <ProgressBar done={p.tasksTotal - p.openTasks} total={p.tasksTotal} label={`${p.tasksTotal - p.openTasks} of ${p.tasksTotal} ${p.tasksTotal === 1 ? 'task' : 'tasks'} done`} />
        {attention.length === 0 ? <Text style={wr.text}>{next.tab ? 'Nothing else needs attention besides your next step above.' : 'Nothing needs attention right now.'}</Text> : attention.map((a) => (
          <ListRow key={a.key} title={a.title} description={a.description} onPress={() => router.push(`${base}/${a.tab}` as never)} />
        ))}
        {p.tasksTotal === 0 ? <Text style={wr.small}>No tasks yet.</Text> : null}
      </Section>

      <Section title="Original brief" note="Copied from the accepted job when the freelancer was hired. Later edits to the job do not change it.">
        <Text style={wr.text}>{o.scope.description || 'Not provided'}</Text>
        <Text style={wr.bold}>Agreed deliverables</Text>
        <Text style={wr.text}>{o.scope.deliverables || 'Not provided'}</Text>
        {o.scope.acceptance ? <><Text style={wr.bold}>Acceptance criteria</Text><Text style={wr.text}>{o.scope.acceptance}</Text></> : null}
        <Text style={wr.text}>{`Agreed pay terms: ${o.scope.pay}`}</Text>
        <Text style={wr.small}>These are the agreed terms from the job. This app does not hold funds, release payments or provide escrow.</Text>
        {o.scope.duration ? <Text style={wr.small}>{`Expected duration: ${o.scope.duration}`}</Text> : null}
      </Section>

      {o.viewer.canManage && o.viewer.nextStates.length > 0 ? (
        <Section title="Project status" note="Only the company can change the project status. Each change asks for confirmation.">
          <StateControls o={o} reload={reload} />
        </Section>
      ) : null}

      <Section title="Something wrong?" note="If the other person asks for payment outside the agreed terms, pressures you to leave the app, or behaves badly, you can report it. A moderator reviews it; the other person is not told who reported.">
        <ReportAction kind="project_party" id={o.project.id} label={o.viewer.role === 'company' ? 'Report the freelancer' : 'Report the company'} />
      </Section>
    </SplitLayout>
  );
}

function Fact({ icon, label, value }: { icon: 'company' | 'account' | 'activity' | 'calendar' | 'clock'; label: string; value: string }) {
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      <View style={styles.factIcon}><Icon name={icon} size={16} color={colors.accentOnTint} /></View>
      <View style={styles.factText}>
        <Text style={wr.small}>{label}</Text>
        <Text style={wr.bold}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  nextHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  nextIcon: { width: 32, height: 32, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  progressHead: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  big: { fontSize: t.title.size, lineHeight: t.title.line, fontWeight: '800', color: colors.text },
  fact: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  factIcon: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.accentTint, alignItems: 'center', justifyContent: 'center' },
  factText: { flex: 1, minWidth: 0 },
  timeline: { gap: 0 },
  tlItem: { flexDirection: 'row', gap: spacing.md },
  tlRail: { width: 14, alignItems: 'center' },
  tlDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.accent, backgroundColor: colors.surface, marginTop: 5 },
  tlDotOn: { backgroundColor: colors.accent },
  tlLine: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 2 },
  tlBody: { flex: 1, minWidth: 0, paddingBottom: spacing.md },
});

function DatesToggle({ o, reload }: { o: Overview; reload: () => void }) {
  const [open, setOpen] = useState(false);
  return open ? <DatesForm o={o} reload={reload} /> : <Button label="Set start and due dates" variant="ghost" onPress={() => setOpen(true)} />;
}

function DatesForm({ o, reload }: { o: Overview; reload: () => void }) {
  const [start, setStart] = useState(o.project.startDate ?? '');
  const [due, setDue] = useState(o.project.dueDate ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const save = async () => {
    const bad = (start && !isValidDate(start)) || (due && !isValidDate(due)) ? 'Use real dates in the form YYYY-MM-DD.' : start && due && due < start ? 'The due date cannot be before the start date.' : null;
    setProblem(bad);
    if (bad) return;
    if (await run(() => updateProjectDates(o.project.id, start || null, due || null))) reload();
  };
  return (
    <View style={wr.block}>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <TextField label="Start date (YYYY-MM-DD)" value={start} onChangeText={setStart} maxLength={10} />
      <TextField label="Due date (YYYY-MM-DD)" value={due} onChangeText={setDue} maxLength={10} error={problem ?? undefined} />
      <Button label="Save dates" variant="secondary" loading={busy} onPress={save} />
    </View>
  );
}

function StateControls({ o, reload, only }: { o: Overview; reload: () => void; only?: ProjectState[] }) {
  const [pending, setPending] = useState<ProjectState | null>(null);
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction();
  const options = o.viewer.nextStates.filter((s) => !only || only.includes(s));
  if (options.length === 0) return null;
  return (
    <View style={wr.block}>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {pending ? (
        <>
          <Text style={wr.text}>{STATE_WARNING[pending] ?? `Change the project status to ${PROJECT_STATE_LABEL[pending]}?`}</Text>
          {pending === 'cancelled' ? <TextField label="Reason (optional)" value={reason} onChangeText={setReason} maxLength={500} /> : null}
          <Button
            label={`Confirm: ${STATE_VERB[pending].toLowerCase()}`}
            variant={pending === 'cancelled' ? 'danger' : 'primary'}
            loading={busy}
            onPress={async () => { if (await run(() => setProjectState(o.project.id, pending, reason))) { setPending(null); reload(); } }}
          />
          <Button label="Not now" variant="ghost" onPress={() => setPending(null)} />
        </>
      ) : (
        <View style={wr.row}>
          {options.map((s) => <Button key={s} label={STATE_VERB[s]} variant={s === 'cancelled' ? 'dangerOutline' : 'secondary'} onPress={() => setPending(s)} />)}
        </View>
      )}
    </View>
  );
}
