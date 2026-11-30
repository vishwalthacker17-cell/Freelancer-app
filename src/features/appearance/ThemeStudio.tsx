import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Banner, Button, Icon, ProgressBar, SegmentTabs, StatusBadge, Tag, webMotion, type IconName } from '@/components';
import { DEFAULT_APPEARANCE, appearanceStore, resolveMode, useAppearance, type Appearance, type ContentWidth, type Density, type LayoutPreset, type Mode } from '@/theme/appearance';
import { THEMES, paletteFor, type Palette, type ThemeId } from '@/theme/palettes';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

type Tab = 'appearance' | 'layout' | 'density';

const MODES: { id: Mode; label: string; icon: IconName; note: string }[] = [
  { id: 'light', label: 'Light', icon: 'sun', note: 'Bright surfaces' },
  { id: 'dark', label: 'Dark', icon: 'moon', note: 'Designed dark surfaces' },
  { id: 'system', label: 'System', icon: 'monitor', note: 'Follows your device' },
];
const LAYOUTS: { id: LayoutPreset; label: string; note: string }[] = [
  { id: 'classic', label: 'Classic sidebar', note: 'Full labels beside your work. Recommended.' },
  { id: 'compact', label: 'Compact sidebar', note: 'Icon rail; expands on hover or click.' },
  { id: 'top', label: 'Top navigation', note: 'Navigation across the top, full-width content.' },
  { id: 'workspace', label: 'Workspace', note: 'Sidebar with a wider canvas for workrooms.' },
];
const DENSITIES: { id: Density; label: string; note: string }[] = [
  { id: 'comfortable', label: 'Comfortable', note: 'More spacing and breathing room.' },
  { id: 'compact', label: 'Compact', note: 'Tighter spacing, more on screen. Text size stays the same.' },
];
const WIDTHS: { id: ContentWidth; label: string; note: string }[] = [
  { id: 'standard', label: 'Standard', note: 'A comfortable reading width.' },
  { id: 'wide', label: 'Wide', note: 'Uses more of large screens.' },
];

const same = (a: Appearance, b: Appearance) => a.theme === b.theme && a.mode === b.mode && a.layout === b.layout && a.density === b.density && a.width === b.width;

/**
 * The Theme Studio: theme, light/dark/system, desktop layout preset, density and content width. Every choice is shown
 * LIVE on the real app (it is a draft); Apply saves it on this device, Cancel (or leaving) restores what was saved,
 * Reset to default goes back to Workola Violet, Light, Classic sidebar, Comfortable, Standard.
 */
export function ThemeStudio({ onClose, inDrawer = false }: { onClose?: () => void; inDrawer?: boolean }) {
  const { saved } = useAppearance();
  const [draft, setDraft] = useState<Appearance>(saved);
  const [tab, setTab] = useState<Tab>('appearance');
  const [savedTick, setSavedTick] = useState(0);
  const applied = useRef(false);
  const dirty = !same(draft, saved);
  const mode = resolveMode(draft.mode);

  // Leaving without Apply restores the saved appearance.
  useEffect(() => () => {
    if (!applied.current) appearanceStore.preview(null);
  }, []);

  const change = (p: Partial<Appearance>) => {
    const next = { ...draft, ...p };
    applied.current = false;
    setDraft(next);
    appearanceStore.preview(same(next, saved) ? null : next);
  };
  const apply = () => {
    applied.current = true;
    appearanceStore.save(draft);
    setSavedTick((n) => n + 1);
  };
  const cancel = () => {
    setDraft(saved);
    appearanceStore.preview(null);
    onClose?.();
  };

  return (
    <View style={styles.wrap}>
      <SegmentTabs
        accessibilityLabel="Customisation sections"
        value={tab}
        onChange={(k) => setTab(k as Tab)}
        options={[{ key: 'appearance', label: 'Appearance' }, { key: 'layout', label: 'Layout' }, { key: 'density', label: 'Density' }]}
      />

      {tab === 'appearance' ? (
        <>
          <Group title="Colour theme" note="Changes buttons, links, selection and navigation. Status colours stay the same in every theme.">
            <View style={styles.grid}>
              {THEMES.map((th) => (
                <Choice key={th.id} selected={draft.theme === th.id} current={saved.theme === th.id} label={th.name} accessibilityLabel={`${th.name} theme. ${th.description}`} onPress={() => change({ theme: th.id })} wide={!inDrawer}>
                  <ThemeSwatch p={paletteFor(th.id, mode)} />
                </Choice>
              ))}
            </View>
          </Group>
          <Group title="Mode" note="Dark mode uses designed dark surfaces, not inverted colours.">
            <View style={styles.grid}>
              {MODES.map((m) => (
                <Choice key={m.id} selected={draft.mode === m.id} current={saved.mode === m.id} label={m.label} accessibilityLabel={`${m.label} mode. ${m.note}`} onPress={() => change({ mode: m.id })} wide={!inDrawer}>
                  <ModeSwatch theme={draft.theme} mode={m.id} icon={m.icon} />
                </Choice>
              ))}
            </View>
          </Group>
        </>
      ) : null}

      {tab === 'layout' ? (
        <>
          <Group title="Desktop layout" note="How navigation is arranged on large screens. Phones always use the bottom bar; tablets use the rail.">
            <View style={styles.grid}>
              {LAYOUTS.map((l) => (
                <Choice key={l.id} selected={draft.layout === l.id} current={saved.layout === l.id} label={l.label} note={l.note} accessibilityLabel={`${l.label}. ${l.note}`} onPress={() => change({ layout: l.id })} wide>
                  <LayoutThumb layout={l.id} p={paletteFor(draft.theme, mode)} />
                </Choice>
              ))}
            </View>
          </Group>
          <Group title="Content width">
            <View style={styles.grid}>
              {WIDTHS.map((w) => (
                <Choice key={w.id} selected={draft.width === w.id} current={saved.width === w.id} label={w.label} note={w.note} accessibilityLabel={`${w.label} width. ${w.note}`} onPress={() => change({ width: w.id })} wide>
                  <WidthThumb wide={w.id === 'wide'} p={paletteFor(draft.theme, mode)} />
                </Choice>
              ))}
            </View>
          </Group>
        </>
      ) : null}

      {tab === 'density' ? (
        <Group title="Density" note="Spacing between and inside cards. Text never gets smaller.">
          <View style={styles.grid}>
            {DENSITIES.map((d) => (
              <Choice key={d.id} selected={draft.density === d.id} current={saved.density === d.id} label={d.label} note={d.note} accessibilityLabel={`${d.label} density. ${d.note}`} onPress={() => change({ density: d.id })} wide>
                <DensityThumb compact={d.id === 'compact'} p={paletteFor(draft.theme, mode)} />
              </Choice>
            ))}
          </View>
        </Group>
      ) : null}

      <LivePreview />

      {savedTick > 0 && !dirty ? (
        <View key={savedTick} {...webMotion({ fhAnim: 'fade' })} style={styles.savedRow} accessibilityLiveRegion="polite">
          <View {...webMotion({ fhAnim: 'check' })} style={styles.savedIcon}><Icon name="check" size={14} color={colors.onAccent} /></View>
          <Text style={styles.savedText}>Saved on this device. It stays after refresh and sign-out.</Text>
        </View>
      ) : dirty ? (
        <Banner tone="info">Previewing changes. Apply to keep them, or Cancel to go back.</Banner>
      ) : null}

      <View style={[styles.footer, inDrawer && styles.footerDrawer]}>
        <Button label="Reset to default" variant="ghost" icon="refresh" size="sm" disabled={same(draft, DEFAULT_APPEARANCE)} onPress={() => change(DEFAULT_APPEARANCE)} />
        <View style={styles.footerRight}>
          <Button label="Cancel" variant="secondary" onPress={cancel} />
          <Button label="Apply changes" icon="check" disabled={!dirty} onPress={apply} />
        </View>
      </View>
    </View>
  );
}

function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={styles.groupTitle}>{title}</Text>
      {note ? <Text style={styles.small}>{note}</Text> : null}
      {children}
    </View>
  );
}

function Choice({ selected, current, label, note, accessibilityLabel, onPress, wide, children }: {
  selected: boolean; current: boolean; label: string; note?: string; accessibilityLabel: string; onPress: () => void; wide?: boolean; children: ReactNode;
}) {
  return (
    <Pressable
      {...webMotion({ fhPress: '1' })}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      accessibilityLabel={`${accessibilityLabel}${current ? ' (current)' : ''}`}
      onPress={onPress}
      style={(s) => [styles.choice, wide && styles.choiceWide, selected && styles.choiceOn, (s as { hovered?: boolean }).hovered && !selected ? styles.choiceHover : null]}
    >
      {children}
      <View style={styles.choiceLabelRow}>
        <Text style={[styles.choiceLabel, selected && styles.choiceLabelOn]} numberOfLines={1}>{label}</Text>
        {current ? <Text style={styles.currentTag}>Current</Text> : null}
      </View>
      {note ? <Text style={styles.small}>{note}</Text> : null}
      {selected ? (
        <View {...webMotion({ fhAnim: 'check' })} style={styles.check}><Icon name="check" size={12} color={colors.onAccent} /></View>
      ) : null}
    </Pressable>
  );
}

// Swatches are drawn from the palette values themselves (not CSS variables), so each card shows ITS theme.
function ThemeSwatch({ p }: { p: Palette }) {
  return (
    <View style={[styles.swatch, { backgroundColor: p.canvas, borderColor: p.border }]}>
      <View style={[styles.swatchBar, { backgroundColor: p.ink }]} />
      <View style={styles.swatchBody}>
        <View style={[styles.swatchPill, { backgroundColor: p.accent }]} />
        <View style={styles.dots}>
          {[p.accent, p.indigo, p.accentTint, p.gold].map((c, i) => <View key={i} style={[styles.dot, { backgroundColor: c, borderColor: p.border }]} />)}
        </View>
      </View>
    </View>
  );
}

function ModeSwatch({ theme, mode, icon }: { theme: ThemeId; mode: Mode; icon: IconName }) {
  const half = (m: 'light' | 'dark') => {
    const p = paletteFor(theme, m);
    return (
      <View style={[styles.modeHalf, { backgroundColor: p.canvas }]}>
        <View style={[styles.modeCard, { backgroundColor: p.surface, borderColor: p.border }]}>
          <View style={[styles.modeLine, { backgroundColor: p.text }]} />
          <View style={[styles.modeBtn, { backgroundColor: p.accent }]} />
        </View>
      </View>
    );
  };
  return (
    <View style={styles.modeSwatch}>
      {mode === 'system' ? <>{half('light')}{half('dark')}</> : half(mode)}
      <View style={styles.modeIcon}><Icon name={icon} size={14} color={colors.text} /></View>
    </View>
  );
}

function LayoutThumb({ layout, p }: { layout: LayoutPreset; p: Palette }) {
  const card = (flex = 1) => <View style={[styles.tCard, { flex, backgroundColor: p.surface, borderColor: p.border }]} />;
  const side = (w: number) => (
    <View style={[styles.tSide, { width: w, backgroundColor: p.ink }]}>
      <View style={[styles.tNav, { backgroundColor: p.accent }]} />
      {[0, 1, 2].map((i) => <View key={i} style={[styles.tNav, { backgroundColor: p.inkSoft }]} />)}
    </View>
  );
  return (
    <View style={[styles.thumb, { backgroundColor: p.canvas, borderColor: p.border }]}>
      {layout === 'top' ? (
        <View style={styles.flex}>
          <View style={[styles.tTop, { backgroundColor: p.surface, borderColor: p.border }]}>
            <View style={[styles.tLogo, { backgroundColor: p.accent }]} />
            {[0, 1, 2, 3].map((i) => <View key={i} style={[styles.tTopItem, { backgroundColor: i === 0 ? p.accentTint : p.surfaceMuted }]} />)}
          </View>
          <View style={styles.tRow}>{card()}{card()}{card()}</View>
          <View style={styles.tRow}>{card(2)}{card()}</View>
        </View>
      ) : (
        <View style={styles.tShell}>
          {side(layout === 'compact' ? 14 : 34)}
          <View style={styles.flex}>
            <View style={styles.tRow}>{card()}{card()}{layout === 'workspace' ? null : card()}</View>
            <View style={styles.tRow}>{card(2)}{layout === 'workspace' ? <View style={[styles.tCard, styles.tAside, { backgroundColor: p.accentTint, borderColor: p.border }]} /> : card()}</View>
          </View>
        </View>
      )}
    </View>
  );
}

function WidthThumb({ wide, p }: { wide: boolean; p: Palette }) {
  return (
    <View style={[styles.thumb, styles.center, { backgroundColor: p.canvas, borderColor: p.border }]}>
      <View style={[styles.widthCol, { width: wide ? '92%' : '64%' }]}>
        <View style={[styles.tCard, { height: 14, backgroundColor: p.surface, borderColor: p.border }]} />
        <View style={[styles.tCard, { height: 22, backgroundColor: p.surface, borderColor: p.border }]} />
      </View>
    </View>
  );
}

function DensityThumb({ compact, p }: { compact: boolean; p: Palette }) {
  return (
    <View style={[styles.thumb, { backgroundColor: p.canvas, borderColor: p.border, gap: compact ? 3 : 7, padding: compact ? 5 : 9 }]}>
      {Array.from({ length: compact ? 5 : 3 }, (_, i) => (
        <View key={i} style={[styles.densityRow, { backgroundColor: p.surface, borderColor: p.border, padding: compact ? 3 : 6 }]}>
          <View style={[styles.densityDot, { backgroundColor: p.accentTint }]} />
          <View style={[styles.modeLine, { backgroundColor: p.textMuted, width: '55%' }]} />
        </View>
      ))}
    </View>
  );
}

/** Real Workola components rendered with the draft (the whole app is previewing it), so the preview is exact. */
function LivePreview() {
  return (
    <View style={styles.preview} accessibilityLabel="Live preview of real components">
      <Text style={styles.overline}>Live preview</Text>
      <View style={styles.previewCard}>
        <View style={styles.previewHead}>
          <View style={styles.previewLogo}><Icon name="jobs" size={16} color={colors.accentOnTint} /></View>
          <View style={styles.flex}>
            <Text style={styles.previewTitle}>Brand identity for a café (sample)</Text>
            <Text style={styles.small}>Preview only · not a real job</Text>
          </View>
          <StatusBadge label="Open" tone="success" />
        </View>
        <View style={styles.tags}>
          <Tag label="₹40,000 per project" tone="gold" />
          <Tag label="Remote" icon="remote" tone="teal" />
          <Tag label="Branding" tone="accent" />
        </View>
        <ProgressBar done={2} total={3} label="2 of 3 tasks done" />
        <View style={styles.tags}>
          <Button label="Primary" size="sm" onPress={() => undefined} />
          <Button label="Secondary" size="sm" variant="secondary" onPress={() => undefined} />
          <Button label="Link" size="sm" variant="ghost" onPress={() => undefined} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg },
  group: { gap: spacing.sm },
  groupTitle: { fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text },
  small: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
  overline: { fontSize: t.overline.size, lineHeight: t.overline.line, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: { flexBasis: 108, flexGrow: 1, maxWidth: 170, padding: spacing.sm, gap: 6, borderRadius: radius.md, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.surface },
  choiceWide: { flexBasis: 180, maxWidth: 320 },
  choiceHover: { borderColor: colors.borderStrong },
  choiceOn: { borderColor: colors.accent, backgroundColor: colors.accentTint },
  choiceLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  choiceLabel: { flexShrink: 1, fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.text },
  choiceLabelOn: { color: colors.accentOnTint, fontWeight: '700' },
  currentTag: { fontSize: 11, lineHeight: 14, fontWeight: '700', color: colors.textMuted, backgroundColor: colors.surfaceMuted, paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.pill, overflow: 'hidden' },
  check: { position: 'absolute', top: 6, right: 6, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  swatch: { height: 54, borderRadius: radius.sm, borderWidth: 1, flexDirection: 'row', overflow: 'hidden' },
  swatchBar: { width: 14 },
  swatchBody: { flex: 1, padding: 6, gap: 6, justifyContent: 'center' },
  swatchPill: { height: 10, width: '60%', borderRadius: 5 },
  dots: { flexDirection: 'row', gap: 4 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1 },
  modeSwatch: { height: 54, borderRadius: radius.sm, flexDirection: 'row', overflow: 'hidden' },
  modeHalf: { flex: 1, padding: 6, justifyContent: 'center' },
  modeCard: { borderWidth: 1, borderRadius: 6, padding: 5, gap: 4 },
  modeLine: { height: 4, borderRadius: 2, width: '70%', opacity: 0.8 },
  modeBtn: { height: 7, width: '45%', borderRadius: 4 },
  modeIcon: { position: 'absolute', left: 4, bottom: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  thumb: { height: 84, borderRadius: radius.sm, borderWidth: 1, padding: 6, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, minWidth: 0, gap: 4 },
  tShell: { flex: 1, flexDirection: 'row', gap: 6 },
  tSide: { borderRadius: 4, padding: 3, gap: 3 },
  tNav: { height: 5, borderRadius: 3 },
  tRow: { flex: 1, flexDirection: 'row', gap: 4 },
  tCard: { borderWidth: 1, borderRadius: 4 },
  tAside: { flex: 1 },
  tTop: { height: 14, borderWidth: 1, borderRadius: 4, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  tLogo: { width: 8, height: 8, borderRadius: 2 },
  tTopItem: { width: 16, height: 6, borderRadius: 3 },
  widthCol: { gap: 4 },
  densityRow: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 4 },
  densityDot: { width: 8, height: 8, borderRadius: 4 },
  preview: { gap: spacing.sm },
  previewCard: { padding: spacing.md, gap: spacing.sm, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  previewHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  previewLogo: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.accentTint, alignItems: 'center', justifyContent: 'center' },
  previewTitle: { fontSize: t.label.size + 1, lineHeight: t.label.line, fontWeight: '700', color: colors.text },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.successTint },
  savedIcon: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  savedText: { flex: 1, fontSize: t.label.size, lineHeight: t.label.line, color: colors.success, fontWeight: '600' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, flexWrap: 'wrap', paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  footerDrawer: { paddingBottom: spacing.sm },
  footerRight: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
});
