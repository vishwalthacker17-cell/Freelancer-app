import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { PortfolioCover } from './PortfolioCover';
import { FREELANCER_SUPPLIED, SectionFrame, SuppliedNote, useMountedRef } from './ProfileParts';
import { StepError, StepLoading } from './StepFrame';
import { deletePortfolioItem, listPortfolio, reorderPortfolio, setPortfolioArchived, type PortfolioItem } from '../portfolioRepository';
import { VISIBILITY_LABEL } from '../validation';
import { Banner, Button, Card, EmptyState, ResponsiveGrid, Tag } from '@/components';
import { toAppError } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { colors, spacing, type as t } from '@/theme/tokens';

const NEW_ITEM = '/freelancer/accounts/portfolio/new';

/** The freelancer's own work samples as a visual gallery (cover, title, role, visibility) with an "Add work sample" action. */
export function PortfolioList() {
  const router = useRouter();
  const load = useAsync(() => listPortfolio({ includeArchived: true }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const mounted = useMountedRef();

  if (load.status === 'loading') return <StepLoading />;
  if (load.status === 'error') return <StepError error={load.error} onRetry={load.reload} />;
  const items = load.data;
  const active = items.filter((i) => !i.archived);
  const archived = items.filter((i) => i.archived);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      load.reload();
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const move = (id: string, delta: -1 | 1) =>
    run(async () => {
      const ids = active.map((i) => i.id);
      const i = ids.indexOf(id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j]!, ids[i]!];
      await reorderPortfolio(ids);
    });

  const card = (it: PortfolioItem, index: number) => (
    <Card key={it.id}>
      <PortfolioCover media={it.media} index={index} />
      <Text style={styles.title} numberOfLines={2}>{it.title}</Text>
      <Text style={styles.small}>{`Portfolio work sample · ${FREELANCER_SUPPLIED}`}</Text>
      <Text style={styles.text} numberOfLines={2}>{`Your role: ${it.contributionRole}`}</Text>
      <View style={styles.row}>
        <Tag label={`Visible to: ${VISIBILITY_LABEL[it.visibility]}`} icon="view" tone="accent" />
        {it.isRedacted ? <Tag label="Client details redacted" icon="lock" /> : null}
        {it.media.length ? <Tag label={`${it.media.length} file${it.media.length === 1 ? '' : 's'}`} icon="files" /> : null}
        {it.tools.trim() ? <Tag label={`Tools: ${it.tools.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 3).join(', ')}`} icon="skills" /> : null}
        {it.publicUrl.trim() ? <Tag label="External link added" icon="external" tone="indigo" /> : null}
      </View>
      {confirm === it.id ? (
        <View style={styles.row}>
          <Text style={styles.text}>Delete this project and its files permanently?</Text>
          <Button label="Yes, delete" variant="danger" onPress={() => run(async () => { await deletePortfolioItem(it.id); setConfirm(null); })} />
          <Button label="Keep" variant="secondary" onPress={() => setConfirm(null)} />
        </View>
      ) : (
        <View style={styles.row}>
          <Button label="Edit" variant="secondary" accessibilityLabel={`Edit ${it.title}`} onPress={() => router.push(`/freelancer/accounts/portfolio/${it.id}` as never)} />
          {!it.archived && index > 0 ? <Button label="Move up" variant="ghost" accessibilityLabel={`Move ${it.title} up`} onPress={() => move(it.id, -1)} /> : null}
          {!it.archived && index < active.length - 1 ? <Button label="Move down" variant="ghost" accessibilityLabel={`Move ${it.title} down`} onPress={() => move(it.id, 1)} /> : null}
          <Button label={it.archived ? 'Restore' : 'Archive'} variant="ghost" accessibilityLabel={`${it.archived ? 'Restore' : 'Archive'} ${it.title}`} onPress={() => run(() => setPortfolioArchived(it.id, !it.archived))} />
          <Button label="Delete" variant="ghost" accessibilityLabel={`Delete ${it.title}`} onPress={() => setConfirm(it.id)} />
        </View>
      )}
    </Card>
  );

  return (
    <SectionFrame
      title="Portfolio"
      subtitle="Work samples that show what you can do."
      backTo="/freelancer/accounts"
      backLabel="Back to accounts"
      width="page"
      actions={active.length > 0 ? <Button label="Add work sample" onPress={() => router.push(NEW_ITEM as never)} /> : undefined}
    >
      <SuppliedNote />
      {error ? <Banner tone="error">{error}</Banner> : null}
      {active.length === 0 ? (
        <Card>
          <EmptyState title="No work samples yet" message="Add a work sample to show companies what you have done: choose a file or link, describe your contribution and save. Only what you choose to share is visible." actionLabel="Add work sample" onAction={() => router.push(NEW_ITEM as never)} />
        </Card>
      ) : (
        <ResponsiveGrid minColumnWidth={300}>{active.map((it, i) => card(it, i))}</ResponsiveGrid>
      )}
      {archived.length > 0 ? (
        <View style={styles.block}>
          <Text style={styles.title}>Archived (hidden from your profile)</Text>
          <ResponsiveGrid minColumnWidth={300}>{archived.map((it, i) => card(it, i))}</ResponsiveGrid>
        </View>
      ) : null}
    </SectionFrame>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text },
  text: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.text },
  small: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
  row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', alignItems: 'center' },
  block: { gap: spacing.md },
});
