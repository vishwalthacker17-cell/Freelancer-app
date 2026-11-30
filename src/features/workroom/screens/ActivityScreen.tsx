import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { WorkroomData, shortDate, useAction, wr } from './WorkroomParts';
import { listActivity } from '../workroomRepository';
import { ACTIVITY_GROUP_LABEL, activityGroup, activityPage, type ActivityGroup, type ActivityItem } from '../workroomModel';
import { Banner, Button, Card, EmptyState } from '@/components';

const GROUPS = Object.keys(ACTIVITY_GROUP_LABEL) as ActivityGroup[];

export function ActivityLine({ a }: { a: ActivityItem }) {
  return <Text style={wr.small}>{`${shortDate(a.at)} · ${a.actor} · ${a.summary}`}</Text>;
}

/**
 * Append-only project history: who did what and when. Events are written by the database when the real change
 * happens; nothing a client sends can create, edit or remove one. Summaries are short text without file links.
 */
export function ActivityScreen({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [extra, setExtra] = useState<ActivityItem[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [group, setGroup] = useState<ActivityGroup | null>(null);
  const { busy, error, run } = useAction();
  return (
    <WorkroomData projectId={projectId} title="Activity" loader={(id) => listActivity(id, 0)}>
      {({ data }) => {
        const items = [...data.items, ...extra];
        const shown = group ? items.filter((a) => activityGroup(a.action) === group) : items;
        const hasMore = more ?? data.hasMore;
        return (
          <>
            <View style={wr.row} accessibilityRole="tablist">
              {[null, ...GROUPS].map((g) => <Button key={g ?? 'all'} label={g ? ACTIVITY_GROUP_LABEL[g] : 'All'} variant={g === group ? 'primary' : 'secondary'} onPress={() => setGroup(g)} />)}
            </View>
            {shown.length === 0 ? (
              <EmptyState title={items.length === 0 ? 'No activity yet' : 'Nothing here'} message={items.length === 0 ? 'Changes to tasks, files, deliverables and status are recorded here.' : 'No events of this kind among the loaded ones.'} />
            ) : (
              shown.map((a, i) => {
                const page = activityPage(a);
                return (
                  <Card key={`${a.at}-${i}`}>
                    <Text style={wr.text}>{a.summary}</Text>
                    <Text style={wr.small}>{`${a.at.slice(0, 16).replace('T', ' ')} UTC · ${a.actor}`}</Text>
                    {page ? <Button label={`Open ${page}`} variant="secondary" accessibilityLabel={`Open ${page}: ${a.summary}`} onPress={() => router.push(`/projects/${projectId}/${page}` as never)} /> : null}
                  </Card>
                );
              })
            )}
            {error ? <Banner tone="error">{error}</Banner> : null}
            {hasMore ? <Button label="Load more" variant="secondary" loading={busy} onPress={() => run(async () => { const next = await listActivity(projectId, items.length); setExtra((e) => [...e, ...next.items]); setMore(next.hasMore); })} /> : null}
          </>
        );
      }}
    </WorkroomData>
  );
}