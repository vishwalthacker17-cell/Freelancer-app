import { StyleSheet, Text, View } from 'react-native';

import type { FeedJob } from '../jobFilters';
import { Avatar, Card, Icon, Skeleton, StatusBadge, Tag } from '@/components';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

/**
 * One job in the feed, in the blueprint's card order: title first; employer (initials tile, name and its real
 * verification state); pay with its basis; work mode, type and level; up to three skills; deadline. Real data only:
 * no applicant counts, urgency or invented badges. The whole card opens the job.
 */
export function FeedCard({ job, onOpen }: { job: FeedJob; onOpen: () => void }) {
  const c = job.card;
  const remote = c.location === 'Remote';
  const location = c.location !== 'Not provided' ? c.location : null;
  const facts = [c.jobType, c.experience].filter((v) => v && v !== 'Not provided');
  return (
    <Card onPress={onOpen} accessibilityLabel={`Open job: ${c.title} at ${c.company}`}>
      <View style={styles.head}>
        <Avatar name={c.company} size={44} square />
        <View style={styles.headText}>
          <Text style={styles.title} numberOfLines={2}>{c.title}</Text>
          <View style={styles.employer}>
            <Text style={styles.company} numberOfLines={1}>{c.company}</Text>
            <StatusBadge label={job.badge.label} tone={job.badge.tone} />
          </View>
        </View>
        <Icon name="chevronRight" size={20} color={colors.textMuted} />
      </View>
      <View style={styles.payRow}>
        <View style={styles.pay}>
          <Text style={styles.payText}>{c.pay}</Text>
        </View>
        {location ? <Tag label={location} icon={remote ? 'remote' : 'location'} tone={remote ? 'teal' : 'neutral'} /> : null}
        {facts.map((f) => <Tag key={f} label={f} />)}
      </View>
      {c.skills.length ? (
        <View style={styles.skills} accessibilityLabel={`Skills: ${c.skills.join(', ')}`}>
          {c.skills.slice(0, 3).map((s) => <Tag key={s} label={s} tone="accent" />)}
        </View>
      ) : null}
      <View style={styles.foot}>
        <Icon name="clock" size={14} color={colors.textMuted} />
        <Text style={styles.deadline}>{c.deadline}</Text>
      </View>
    </Card>
  );
}

export function FeedSkeleton({ count = 4 }: { count?: number }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading jobs" style={styles.skeletonWrap}>
      {Array.from({ length: count }, (_, i) => (
        <Card key={i}>
          <View style={styles.head}>
            <Skeleton width={44} height={44} />
            <View style={styles.headText}>
              <Skeleton width="70%" height={18} />
              <Skeleton width="45%" />
            </View>
          </View>
          <Skeleton width="38%" height={22} />
          <Skeleton width="60%" />
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  headText: { flex: 1, minWidth: 0, gap: 4 },
  title: { fontSize: t.subtitle.size + 1, lineHeight: t.subtitle.line + 2, fontWeight: '700', color: colors.text },
  employer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  company: { flexShrink: 1, fontSize: t.label.size + 1, lineHeight: t.label.line, color: colors.textMuted, fontWeight: '500' },
  payRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  pay: { paddingHorizontal: spacing.sm + 2, paddingVertical: 4, borderRadius: radius.sm, backgroundColor: colors.goldTint },
  payText: { fontSize: t.label.size + 1, lineHeight: t.label.line, fontWeight: '800', color: colors.goldOnTint },
  skills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.borderSubtle },
  deadline: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
  skeletonWrap: { gap: spacing.md },
});
