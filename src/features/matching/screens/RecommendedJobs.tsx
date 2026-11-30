import { useRouter } from 'expo-router';
import { jobDetailHref } from '@/features/analytics/jobViewSource';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { MatchLines } from './MatchExplanation';
import { MATCH_DISCLAIMER, ORDER_EXPLANATION, RECOMMENDATION_RULE, explainMatch, profileGaps, summaryLines } from '../matchModel';
import { dismissRecommendation, getMatchingPrefs, listRecommended, restoreRecommendations, setMatchingPref, type Recommended } from '../matchRepository';
import { Banner, Button, Card, ErrorState, Icon, LoadingState, ResponsiveGrid } from '@/components';
import { FeedCard } from '@/features/discovery/screens/FeedCard';
import { useBreakpoint } from '@/shell';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, radius, spacing } from '@/theme/tokens';

/**
 * Recommended jobs for the freelancer, with the reasons for each. It sits above search and never replaces it: every open job is
 * still available through the search and filters below. The freelancer can dismiss a job, undo it, turn recommendations off, or stop
 * them using saved filters. Nothing here is a score; every line states a fact or says what to add to the profile.
 */
export function RecommendedJobs() {
  const prefs = useAsync(getMatchingPrefs);
  if (prefs.status === 'loading') return null;
  if (prefs.status === 'error') return null; // recommendations are optional: search below keeps working
  return <Body prefs={prefs.data} reloadPrefs={prefs.reload} />;
}

function Body({ prefs, reloadPrefs }: { prefs: { enabled: boolean; useSavedFilters: boolean }; reloadPrefs: () => void }) {
  const router = useRouter();
  const list = useAsync(() => listRecommended(0));
  // On phones the recommendations start collapsed so search and the job list are visible without scrolling past them.
  const [open, setOpen] = useState(useBreakpoint() !== 'phone');
  const [showWhy, setShowWhy] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [extra, setExtra] = useState<Recommended[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [undo, setUndo] = useState<{ id: string; title: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => {
    setHidden([]);
    setExtra([]);
    setMore(null);
    list.reload();
  };
  const act = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(null);
    }
  };
  const setPref = (k: 'enabled' | 'use_saved_filters', v: boolean) => act(`pref-${k}`, async () => { await setMatchingPref(k, v); reloadPrefs(); refresh(); });

  const header = (
    <>
      <View style={styles.row}>
        <View style={styles.badge}><Icon name="recommended" size={18} color={colors.goldOnTint} /></View>
        <Text accessibilityRole="header" style={[styles.title, styles.grow]}>Recommended for you</Text>
        <Button label={open ? 'Hide' : 'Show'} variant="secondary" accessibilityLabel={open ? 'Hide recommendations' : 'Show recommendations'} onPress={() => setOpen((v) => !v)} />
      </View>
      {open ? <Text style={styles.small}>{RECOMMENDATION_RULE}</Text> : null}
    </>
  );

  if (!prefs.enabled) {
    return (
      <Card>
        {header}
        {open ? (
          <>
            <Text style={styles.text}>Recommendations are turned off. Your search and filters below are not affected.</Text>
            {error ? <Banner tone="error">{error}</Banner> : null}
            <Button label="Turn recommendations on" variant="secondary" loading={busy === 'pref-enabled'} onPress={() => setPref('enabled', true)} />
          </>
        ) : null}
      </Card>
    );
  }
  if (!open) return <Card>{header}</Card>;
  if (list.status === 'loading') return <Card>{header}<LoadingState label="Finding jobs that line up with your profile" /></Card>;
  if (list.status === 'error') return <Card>{header}<ErrorState kind={list.error.kind} onRetry={list.reload} /></Card>;

  const page = list.data;
  const items = [...page.items, ...extra].filter((r) => !hidden.includes(r.job.id));
  const hasMore = more ?? page.hasMore;
  const gaps = profileGaps(page.profile);

  const dismiss = (r: Recommended) => act(`d-${r.job.id}`, async () => {
    await dismissRecommendation(r.job.id);
    setHidden((h) => [...h, r.job.id]);
    setUndo({ id: r.job.id, title: r.job.card.title });
  });
  const loadMore = () => act('more', async () => {
    // dismissed jobs have left the server's list, so the next page starts after the jobs still shown
    const next = await listRecommended(Math.max(0, page.items.length + extra.length - hidden.length));
    setExtra((e) => [...e, ...next.items]);
    setMore(next.hasMore);
  });

  return (
    <Card>
      {header}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {undo ? (
        <Banner tone="info">{`Dismissed "${undo.title}". It stays in search.`}</Banner>
      ) : null}
      {undo ? <Button label="Undo" variant="secondary" loading={busy === 'undo'} onPress={() => act('undo', async () => { await restoreRecommendations(undo.id); setUndo(null); refresh(); })} /> : null}

      {!page.profile.enough ? (
        <>
          <Text style={styles.text}>{gaps}</Text>
          <Button label="Update your profile" onPress={() => router.push('/freelancer/accounts/profile' as never)} />
        </>
      ) : items.length === 0 ? (
        <Text style={styles.text}>No open jobs line up with your profile right now. Search and filters below still show every open job.</Text>
      ) : (
        <>
          {gaps ? <Text style={styles.small}>{gaps}</Text> : null}
          <ResponsiveGrid minColumnWidth={300} gap={spacing.md}>
          {items.map((r) => (
            <View key={r.job.id} style={styles.item}>
              <FeedCard job={r.job} onOpen={() => router.push(jobDetailHref(r.job.id, 'recommended') as never)} />
              <MatchLines lines={showWhy === r.job.id ? explainMatch(r.match, page.profile) : summaryLines(r.match, page.profile)} />
              <View style={styles.row}>
                <Button size="sm" label={showWhy === r.job.id ? 'Hide reasons' : 'Why this job?'} variant="subtle" accessibilityLabel={`Why is ${r.job.card.title} recommended?`} onPress={() => setShowWhy(showWhy === r.job.id ? null : r.job.id)} />
                <Button size="sm" label="Not interested" variant="ghost" accessibilityLabel={`Dismiss recommendation: ${r.job.card.title}`} loading={busy === `d-${r.job.id}`} onPress={() => dismiss(r)} />
              </View>
            </View>
          ))}
          </ResponsiveGrid>
          {hasMore ? <Button label="Show more recommendations" variant="secondary" loading={busy === 'more'} onPress={loadMore} /> : null}
        </>
      )}

      <View style={[styles.row, styles.settings]}>
        {page.dismissedCount > 0 ? <Button label={`Show dismissed (${page.dismissedCount})`} variant="ghost" size="sm" loading={busy === 'restore'} onPress={() => act('restore', async () => { await restoreRecommendations(); setUndo(null); refresh(); })} /> : null}
        <Button label={prefs.useSavedFilters ? 'Stop using my saved filters' : 'Use my saved filters'} variant="ghost" size="sm" loading={busy === 'pref-use_saved_filters'} onPress={() => setPref('use_saved_filters', !prefs.useSavedFilters)} />
        <Button label="Turn recommendations off" variant="ghost" size="sm" loading={busy === 'pref-enabled'} onPress={() => setPref('enabled', false)} />
      </View>
      <Text style={styles.small}>{prefs.useSavedFilters ? 'Pay, city and remote preferences come from your saved job filters.' : 'Your saved job filters are not used for matching.'}</Text>
      <Text style={styles.small}>How recommendations are ordered:</Text>
      {ORDER_EXPLANATION.map((o, i) => <Text key={o} style={styles.small}>{`${i + 1}. ${o}`}</Text>)}
      <Text style={styles.small}>{MATCH_DISCLAIMER}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  grow: { flexGrow: 1, flexShrink: 1 },
  item: { gap: spacing.sm, padding: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.canvas },
  settings: { paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.borderSubtle },
  badge: { width: 32, height: 32, borderRadius: radius.md, backgroundColor: colors.goldTint, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
