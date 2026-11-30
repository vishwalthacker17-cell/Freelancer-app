import { useRouter } from 'expo-router';
import { jobDetailHref } from '@/features/analytics/jobViewSource';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FeedCard, FeedSkeleton } from './FeedCard';
import { FilterForm } from './FilterForm';
import { FilterSheet } from './FilterSheet';
import { HomeHero, HomeStats } from './HomeHero';
import { listAllRoles, searchJobs } from '../discoveryRepository';
import { filterStore, useFilterState } from '../filterStore';
import { EMPTY_FILTERS, activeChips, filterKey, isEmptyFilters, validateFilters, type FeedJob, type JobFilters, type Lookups } from '../jobFilters';
import { Banner, Button, ErrorState, FilterChip, IconButton, Screen, SectionHeader, TextField } from '@/components';
import { MyProjectsCard } from '@/features/applications/screens/MyProjectsCard';
import { FilterHelper } from '@/features/assistant/screens/FilterHelper';
import { RecommendedJobs } from '@/features/matching/screens/RecommendedJobs';
import { SetupBanner, useAccount } from '@/features/auth';
import { listIndustries } from '@/features/freelancer-profile/skillsRepository';
import { useBreakpoint } from '@/shell';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, fontSize, lineHeight, radius, spacing } from '@/theme/tokens';

/**
 * Freelancer Home: live, paginated feed of OPEN jobs with search, the PRD filters, removable
 * chips and a visible count. Desktop shows the filters as a side panel; phones/tablets use a
 * bottom sheet. Filters survive opening a job and coming back, and are saved to the
 * freelancer's preferences (never a location).
 */
export function JobFeed() {
  const account = useAccount();
  if (account.status !== 'signed_in') return null;
  return <Feed userId={account.userId} />;
}

function Feed({ userId }: { userId: string }) {
  const init = useAsync(async () => {
    await filterStore.ensure(userId);
    const [industries, roles] = await Promise.all([listIndustries(), listAllRoles()]);
    return { industries, roles } satisfies Lookups;
  });
  if (init.status === 'loading') {
    return (
      <Screen title="Jobs">
        <FeedSkeleton />
      </Screen>
    );
  }
  if (init.status === 'error') {
    return (
      <Screen title="Jobs">
        <ErrorState kind={init.error.kind} onRetry={init.reload} />
      </Screen>
    );
  }
  return <FeedLayout lookups={init.data} />;
}

function FeedLayout({ lookups }: { lookups: Lookups }) {
  const account = useAccount();
  const name = account.status === 'signed_in' ? account.displayName : '';
  const router = useRouter();
  const breakpoint = useBreakpoint();
  const { filters } = useFilterState();
  const [sheet, setSheet] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [searchKey, setSearchKey] = useState(0); // remount the search box after chip/clear changes
  const desktop = breakpoint === 'desktop';
  const set = useCallback((f: JobFilters) => filterStore.set(f), []);
  const chips = activeChips(filters, lookups);
  const errors = validateFilters(filters);

  const clearAll = () => {
    filterStore.clearAll();
    setSearchKey((k) => k + 1);
  };
  // Keep the search words, drop every other filter (offered when search + filters find nothing).
  const searchAll = () => set({ ...EMPTY_FILTERS, query: filters.query });

  const feed = Object.keys(errors).length ? <Banner tone="error">{Object.values(errors)[0] ?? 'Check the filters.'}</Banner> : <FeedBody key={`${filterKey(filters)}#${refresh}`} filters={filters} onClear={clearAll} onSearchAll={searchAll} />;

  return (
    <Screen
      title="Home"
      width="wide"
      header={
        <HomeHero
          name={name}
          search={<SearchBar key={searchKey} value={filters.query} onCommit={(query) => set({ ...filters, query })} />}
          industries={lookups.industries}
          selected={filters.industryIds}
          onToggle={(id) => set({ ...filters, industryIds: filters.industryIds.includes(id) ? filters.industryIds.filter((x) => x !== id) : [...filters.industryIds, id] })}
        />
      }
    >
      <SetupBanner />
      <HomeStats />
      <MyProjectsCard />
      <FilterHelper
        lookups={lookups}
        onApply={(f) => {
          set(f);
          setSearchKey((k) => k + 1);
        }}
      />
      <RecommendedJobs />
      <SectionHeader
        title="All open jobs"
        subtitle="Open jobs from companies. Newest first unless you sort by pay."
        icon="jobs"
        action={
          <View style={styles.row}>
            {!desktop ? <Button label={chips.length ? `Filters (${chips.length})` : 'Filters'} variant="secondary" icon="filters" onPress={() => setSheet(true)} /> : null}
            <Button label="Saved jobs" variant="secondary" icon="saved" onPress={() => router.push('/freelancer/saved' as never)} />
            <Button label="Refresh" variant="ghost" icon="refresh" onPress={() => setRefresh((r) => r + 1)} />
          </View>
        }
      />
      {chips.length ? (
        <View style={styles.chips} accessibilityLabel="Selected filters">
          {chips.map((c) => (
            <FilterChip
              key={c.key}
              label={c.label}
              accessibilityLabel={`Remove filter: ${c.label}`}
              onRemove={() => {
                set(c.remove(filters));
                if (c.key === 'q') setSearchKey((k) => k + 1);
              }}
            />
          ))}
          <Button label="Clear all" variant="ghost" onPress={clearAll} />
        </View>
      ) : null}
      {desktop ? (
        <View style={styles.desktop}>
          <View style={styles.panel}>
            <Text accessibilityRole="header" style={styles.heading}>Filters</Text>
            <FilterForm value={filters} onChange={set} lookups={lookups} />
          </View>
          <View style={styles.results}>{feed}</View>
        </View>
      ) : (
        <View style={styles.results}>{feed}</View>
      )}
      <FilterSheet
        visible={sheet}
        value={filters}
        lookups={lookups}
        onClose={() => setSheet(false)}
        onApply={(f) => {
          set(f);
          setSheet(false);
        }}
      />
    </Screen>
  );
}

/** Debounced search box (title, keyword, skill, company). */
/**
 * Search box: results update as you type (debounced), on Enter and with the Search button; the clear button removes
 * the words. Leading and trailing spaces are ignored. Matching (every word, any field, case-insensitive) is done by
 * the search_open_jobs function.
 */
function SearchBar({ value, onCommit }: { value: string; onCommit: (q: string) => void }) {
  const [text, setText] = useState(value);
  const commit = (q: string) => onCommit(q.trim());
  useEffect(() => {
    if (text.trim() === value.trim()) return;
    const t = setTimeout(() => onCommit(text.trim()), 450);
    return () => clearTimeout(t);
  }, [text, value, onCommit]);
  return (
    <View style={styles.searchRow}>
      <View style={styles.searchField}>
        <TextField label="Search jobs" value={text} onChangeText={setText} autoCapitalize="none" autoCorrect={false} maxLength={80} placeholder="Title, skill, company, location or job type" returnKeyType="search" onSubmitEditing={() => commit(text)} />
      </View>
      {text ? <IconButton icon="close" accessibilityLabel="Clear search" onPress={() => { setText(''); commit(''); }} /> : null}
      <Button label="Search" icon="search" accessibilityLabel="Search jobs" onPress={() => commit(text)} />
    </View>
  );
}

function FeedBody({ filters, onClear, onSearchAll }: { filters: JobFilters; onClear: () => void; onSearchAll: () => void }) {
  const router = useRouter();
  const first = useAsync(() => searchJobs(filters, 0));
  const [extra, setExtra] = useState<FeedJob[]>([]);
  const [more, setMore] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (first.status === 'loading') return <FeedSkeleton />;
  if (first.status === 'error') return <ErrorState kind={first.error.kind} onRetry={first.reload} />;
  const page = first.data;
  const items = [...page.items, ...extra];
  const hasMore = more ?? page.hasMore;
  const empty = isEmptyFilters(filters);
  const query = filters.query.trim();
  const otherFilters = !isEmptyFilters({ ...filters, query: '' });

  const loadMore = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await searchJobs(filters, items.length);
      setExtra((e) => [...e, ...next.items]);
      setMore(next.hasMore);
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.count}>{`${page.total} ${page.total === 1 ? 'job' : 'jobs'}${empty ? '' : page.total === 1 ? ' matches your search and filters' : ' match your search and filters'}`}</Text>
      {items.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.text}>
            {empty
              ? 'There are no open jobs right now. Check back soon.'
              : query && otherFilters
                ? `No jobs match “${query}” together with your other filters.`
                : query
                  ? `No open jobs match “${query}”. Try fewer or different words.`
                  : 'No jobs match these filters.'}
          </Text>
          <View style={styles.row}>
            {query && otherFilters ? <Button label={`Search all jobs for “${query}”`} onPress={onSearchAll} /> : null}
            {!empty ? <Button label={query && !otherFilters ? 'Clear search' : 'Clear all filters'} variant={query && otherFilters ? 'secondary' : 'primary'} onPress={onClear} /> : null}
          </View>
        </View>
      ) : (
        items.map((j) => <FeedCard key={j.id} job={j} onOpen={() => router.push(jobDetailHref(j.id, 'feed') as never)} />)
      )}
      {error ? <Banner tone="error">{error}</Banner> : null}
      {hasMore ? <Button label="Load more jobs" variant="secondary" onPress={loadMore} loading={busy} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  desktop: { flexDirection: 'row', gap: spacing.xl, alignItems: 'flex-start' },
  panel: { width: 300, gap: spacing.md, padding: spacing.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg },
  results: { flex: 1, gap: spacing.md, minWidth: 0 },
  row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  chips: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  heading: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  count: { fontSize: fontSize.body, lineHeight: lineHeight.body, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text, textAlign: 'center' },
  empty: { gap: spacing.md, alignItems: 'center', paddingVertical: spacing.xl },
  searchRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  searchField: { flex: 1, minWidth: 0 },
});

