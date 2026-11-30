import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { listMyOffers, listSavedJobs } from '@/features/applications/applyRepository';
import { listMyProjects } from '@/features/workroom/workroomRepository';
import { GradientSurface, Icon, ResponsiveGrid, StatCard, webMotion } from '@/components';
import { useBreakpoint } from '@/shell';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/**
 * The freelancer's personalised Home header: greeting, the job search and quick industry chips on a violet gradient.
 * The chips are real filters (they toggle the industry filter below); nothing here is a score or a promise.
 */
export function HomeHero({ name, search, industries, selected, onToggle }: {
  name: string;
  search: ReactNode;
  industries: { id: number; name: string }[];
  selected: number[];
  onToggle: (id: number) => void;
}) {
  const phone = useBreakpoint() === 'phone';
  const first = name.trim().split(/\s+/)[0] ?? '';
  return (
    <GradientSurface name="hero" style={[styles.hero, phone && styles.heroPhone]}>
      <View style={styles.decorA} />
      <View style={styles.decorB} />
      <View style={styles.heroText}>
        <Text accessibilityRole="header" style={[styles.greet, phone && styles.greetPhone]}>{first ? `${greeting()}, ${first}` : greeting()}</Text>
        <Text style={styles.sub}>Find opportunities, work on your projects and grow your career.</Text>
      </View>
      <View style={styles.searchPanel}>{search}</View>
      {industries.length ? (
        <View style={styles.chipsBlock}>
          <Text style={styles.chipsLabel}>Browse by industry</Text>
          <View style={styles.chips}>
            {industries.slice(0, 8).map((i) => {
              const on = selected.includes(i.id);
              return (
                <Pressable
                  key={i.id}
                  {...webMotion({ fhPress: '1' })}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  accessibilityLabel={`Filter by industry: ${i.name}`}
                  onPress={() => onToggle(i.id)}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  {on ? <Icon name="check" size={12} color={colors.accentOnTint} /> : null}
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{i.name}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
    </GradientSurface>
  );
}

type Counts = { applications: number; projects: number; saved: number };

/**
 * Real counts for the signed-in freelancer, read through the same RLS-protected calls the Job offers, Projects and
 * Saved pages use. Hidden while loading or when any count is unavailable, so no number is ever guessed.
 */
export function HomeStats() {
  const router = useRouter();
  const [counts, setCounts] = useState<Counts | null>(null);
  useEffect(() => {
    let alive = true;
    Promise.all([listMyOffers(0), listMyProjects(), listSavedJobs(0)])
      .then(([o, p, s]) => alive && setCounts({ applications: o.total, projects: p.filter((x) => x.state !== 'completed' && x.state !== 'cancelled').length, saved: s.total }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  if (!counts) return null;
  return (
    <ResponsiveGrid minColumnWidth={200} gap={spacing.md}>
      <StatCard label="Applications" value={counts.applications} icon="applications" tone="accent" onPress={() => router.push('/freelancer/offers' as never)} />
      <StatCard label="Active projects" value={counts.projects} icon="projects" tone="teal" onPress={() => router.push('/freelancer/projects' as never)} />
      <StatCard label="Saved jobs" value={counts.saved} icon="saved" tone="coral" onPress={() => router.push('/freelancer/saved' as never)} />
    </ResponsiveGrid>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: spacing.xxl, gap: spacing.lg },
  heroPhone: { padding: spacing.lg, borderRadius: radius.lg },
  decorA: { position: 'absolute', right: -60, top: -80, width: 260, height: 260, borderRadius: 130, backgroundColor: colors.accentOnInk, opacity: 0.12 },
  decorB: { position: 'absolute', right: 120, bottom: -90, width: 180, height: 180, borderRadius: 90, backgroundColor: colors.coral, opacity: 0.16 },
  heroText: { gap: spacing.xs, maxWidth: 640 },
  greet: { fontSize: 32, lineHeight: 40, fontWeight: '800', color: colors.onInk, letterSpacing: -0.6 },
  greetPhone: { fontSize: 24, lineHeight: 30 },
  sub: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.onInkMuted },
  searchPanel: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, maxWidth: 760 },
  chipsBlock: { gap: spacing.sm },
  chipsLabel: { fontSize: t.overline.size, lineHeight: t.overline.line, fontWeight: '700', color: colors.onInkMuted, textTransform: 'uppercase', letterSpacing: 0.8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.inkSoft, borderWidth: 1, borderColor: colors.inkSoft },
  chipOn: { backgroundColor: colors.accentTint, borderColor: colors.accentTint },
  chipText: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.onInk },
  chipTextOn: { color: colors.accentOnTint },
});
