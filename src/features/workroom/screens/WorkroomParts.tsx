import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getOverview } from '../workroomRepository';
import { PROJECT_STATE_LABEL, type Overview, type ProjectState } from '../workroomModel';
import { Banner, Breadcrumbs, Card, ErrorState, GradientSurface, Icon, LoadingState, Screen, StatusBadge } from '@/components';
import { projectsHref } from '@/shell/navConfig';
import { useBreakpoint } from '@/shell';
import type { StatusTone } from '@/components/StatusBadge';
import { toAppError, type AppError } from '@/lib/errors';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

export const STATE_TONE: Record<ProjectState, StatusTone> = { setup: 'neutral', active: 'success', in_review: 'info', revision_requested: 'warning', completed: 'success', cancelled: 'danger' };

type Ctx<T> = { o: Overview; data: T; reload: () => void };
type State<T> = { status: 'loading' } | { status: 'error'; error: AppError } | { status: 'ready'; o: Overview; data: T };

/**
 * Loads the project overview (role, state, writable) together with one page's data, shows loading / error with retry /
 * permission-denied states, and keeps showing the previous data while a reload runs so forms do not flicker away.
 * A project the caller is not a member of fails with `not_found` (the same screen for "missing" and "not yours").
 */
export function WorkroomData<T>({ projectId, title, subtitle, loader, children }: {
  projectId: string; title: string; subtitle?: string; loader: (id: string) => Promise<T>; children: (ctx: Ctx<T>) => ReactNode;
}) {
  const [state, setState] = useState<State<T>>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const [loadData] = useState(() => loader); // screens are keyed by project id, so the first loader stays valid
  const phone = useBreakpoint() === 'phone';
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    let alive = true;
    Promise.all([getOverview(projectId), loadData(projectId)])
      .then(([o, data]) => {
        if (alive) setState({ status: 'ready', o, data });
      })
      .catch((e: unknown) => {
        if (alive) setState({ status: 'error', error: toAppError(e) });
      });
    return () => {
      alive = false;
    };
  }, [projectId, loadData, tick]);

  if (state.status === 'loading') return <Screen title={title}><LoadingState label={`Loading ${title.toLowerCase()}`} /></Screen>;
  if (state.status === 'error') return <Screen title={title}><ErrorState kind={state.error.kind} onRetry={reload} /></Screen>;
  const { o } = state;
  return (
    <Screen
      title={title}
      subtitle={subtitle ?? o.project.title}
      width="page"
      header={
        <GradientSurface name="hero" style={[styles.hero, phone && styles.heroPhone]}>
          <View style={styles.heroGlow} />
          <Breadcrumbs tone="onDark" items={[{ label: 'Projects', href: projectsHref[o.viewer.role] }, ...(title === 'Overview' ? [] : [{ label: o.project.title, href: `/projects/${o.project.id}` as never }]), { label: title === 'Overview' ? o.project.title : title }]} />
          <Text style={styles.eyebrow}>{`Project workroom · ${title}`}</Text>
          <Text accessibilityRole="header" style={[styles.heroTitle, phone && styles.heroTitlePhone]}>{o.project.title}</Text>
          <View style={styles.heroMeta}>
            <View style={styles.statusChip}><StatusBadge label={PROJECT_STATE_LABEL[o.project.state]} tone={STATE_TONE[o.project.state]} /></View>
            <Icon name="company" size={14} color={colors.onInkMuted} />
            <Text style={styles.heroMetaText}>{o.parties.company}</Text>
            <Icon name="account" size={14} color={colors.onInkMuted} />
            <Text style={styles.heroMetaText}>{o.parties.freelancer}</Text>
          </View>
          {subtitle ? <Text style={styles.heroMetaText}>{subtitle}</Text> : null}
        </GradientSurface>
      }
    >
      {!o.viewer.writable ? <Banner tone="info">{`This project is ${PROJECT_STATE_LABEL[o.project.state].toLowerCase()} and read-only. You can still read everything and download files.`}</Banner> : null}
      {children({ o, data: state.data, reload })}
    </Screen>
  );
}

/** Runs one mutation at a time with a safe message; ignores results after unmount. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => () => void (mounted.current = false), []);
  const run = async (fn: () => Promise<void>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      if (mounted.current) setError(toAppError(e).message);
      return false;
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  return { busy, error, run, clear: () => setError(null) };
}

export function Section({ title, children, note }: { title: string; children?: ReactNode; note?: string }) {
  return (
    <Card>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {note ? <Text style={styles.small}>{note}</Text> : null}
      {children}
    </Card>
  );
}

export const shortDate = (v: string | null): string => (v ? v.slice(0, 10) : 'Not set');

export const wr = StyleSheet.create({
  text: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.text },
  small: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
  bold: { fontSize: t.bodyStrong.size, lineHeight: t.bodyStrong.line, fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  block: { gap: spacing.xs },
});
const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: spacing.xl, gap: spacing.sm },
  heroPhone: { padding: spacing.lg, borderRadius: radius.lg },
  heroGlow: { position: 'absolute', right: -50, bottom: -120, width: 260, height: 260, borderRadius: 130, backgroundColor: colors.gold, opacity: 0.16 },
  eyebrow: { fontSize: t.overline.size, lineHeight: t.overline.line, fontWeight: '700', color: colors.onInkMuted, textTransform: 'uppercase', letterSpacing: 0.8 },
  heroTitle: { fontSize: 28, lineHeight: 36, fontWeight: '800', color: colors.onInk, letterSpacing: -0.5 },
  heroTitlePhone: { fontSize: 22, lineHeight: 28 },
  heroMeta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  heroMetaText: { fontSize: t.label.size, lineHeight: t.label.line, color: colors.onInk, fontWeight: '500', marginRight: spacing.sm },
  statusChip: { borderRadius: radius.pill, backgroundColor: colors.surface, paddingHorizontal: 2, paddingVertical: 1, marginRight: spacing.sm },
  title: { fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text },
  small: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
});
