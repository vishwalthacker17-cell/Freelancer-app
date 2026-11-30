import { useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';

import { BEACON_ASPECT, BEACON_PATHS, BEACON_VIEWBOX } from './beaconGeometry';
import { BRAND } from './brand';
import { useAppearance } from '@/theme/appearance';
import { BEACON_MONO, beaconColorsFor, type BeaconRoles, type BeaconSurface } from '@/theme/palettes';
import { colors, type as t } from '@/theme/tokens';

/**
 * Where the logo sits: 'auto' follows the page (light or dark mode); 'dark' = always a dark surface (the navigation
 * sidebar, gradient headers); 'light' = always a light surface.
 */
export type LogoSurface = 'auto' | BeaconSurface;
/** color = theme-aware (default); mono-white / mono-dark = single-colour versions. */
export type LogoVariant = 'color' | 'mono-white' | 'mono-dark';

/** Resolves the theme-aware colours from the CURRENT appearance (the Theme Studio draft while previewing). */
export function useBeaconColors(surface: LogoSurface = 'auto', variant: LogoVariant = 'color'): BeaconRoles {
  const { current, mode } = useAppearance();
  if (variant !== 'color') {
    const c = variant === 'mono-white' ? BEACON_MONO.white : BEACON_MONO.dark;
    return { roof: [c, c], lantern: [c, c], tower: [c, c], base: [c, c], beam: c, wordmark: c };
  }
  return beaconColorsFor(current.theme, surface === 'auto' ? mode : surface);
}

/**
 * The Workola Beacon symbol: lighthouse (guidance), golden beam (opportunities and connections), curved base. Vector
 * (SVG), so it is sharp at any size; geometry comes from beaconGeometry.ts and colours from the active theme, mode and
 * surface, so it recolours immediately when any of them changes. `size` is the height in px; the width follows the
 * original proportions. `crop="icon"` gives the square app-icon framing.
 */
export function BeaconMark({ size = 36, surface = 'auto', variant = 'color', crop = 'full' }: { size?: number; surface?: LogoSurface; variant?: LogoVariant; crop?: 'full' | 'icon' }) {
  const c = useBeaconColors(surface, variant);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, ''); // unique gradient ids per instance (duplicate SVG ids break on web)
  const id = (k: string) => `wk-${k}-${uid}`;
  const width = crop === 'icon' ? size : Math.round(size * BEACON_ASPECT);
  const grad = (k: string, [a, b]: readonly [string, string], x2 = '0', y2 = '1') => (
    <LinearGradient id={id(k)} x1="0" y1="0" x2={x2} y2={y2}>
      <Stop offset="0" stopColor={a} />
      <Stop offset="1" stopColor={b} />
    </LinearGradient>
  );
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width, height: size }}>
      <Svg width={width} height={size} viewBox={crop === 'icon' ? BEACON_VIEWBOX.icon : BEACON_VIEWBOX.full}>
        <Defs>
          {grad('roof', c.roof)}
          {grad('lantern', c.lantern, '1', '0')}
          {grad('tower', c.tower)}
          {grad('base', c.base, '1', '0')}
          <LinearGradient id={id('beam')} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={c.beam} stopOpacity={1} />
            <Stop offset="0.55" stopColor={c.beam} stopOpacity={0.55} />
            <Stop offset="1" stopColor={c.beam} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <G>
          <Path d={BEACON_PATHS.beam} fill={`url(#${id('beam')})`} />
          <Path d={BEACON_PATHS.roof} fill={`url(#${id('roof')})`} />
          <Path d={BEACON_PATHS.lantern} fill={`url(#${id('lantern')})`} />
          <Path d={BEACON_PATHS.tower} fill={`url(#${id('tower')})`} fillRule="evenodd" />
          <Path d={BEACON_PATHS.base} fill={`url(#${id('base')})`} />
        </G>
      </Svg>
    </View>
  );
}

/** The Workola wordmark (live text, so it stays sharp and readable); colour follows the theme and surface. */
export function Wordmark({ size = 22, surface = 'auto', variant = 'color' }: { size?: number; surface?: LogoSurface; variant?: LogoVariant }) {
  const c = useBeaconColors(surface, variant);
  return (
    <Text accessibilityLabel={BRAND.name} numberOfLines={1} style={[styles.word, { fontSize: size, lineHeight: Math.round(size * 1.2), color: c.wordmark }]}>
      {BRAND.name}
    </Text>
  );
}

/**
 * The central logo component.
 *  - horizontal: lighthouse + Workola wordmark (expanded sidebar, top navigation, auth, branded pages)
 *  - compact: smaller lockup for tight bars (workspace sidebar)
 *  - icon: the lighthouse only (collapsed / compact rail, phone header, favicon-like spots)
 * Theme, light/dark/system mode and the Theme Studio preview all apply instantly; nothing is hard-coded per page.
 */
export function WorkolaLogo({ lockup = 'horizontal', size = 36, surface = 'auto', variant = 'color', showTagline = false }: {
  lockup?: 'horizontal' | 'compact' | 'icon';
  size?: number;
  surface?: LogoSurface;
  variant?: LogoVariant;
  showTagline?: boolean;
}) {
  if (lockup === 'icon') return <BeaconMark size={size} surface={surface} variant={variant} crop="icon" />;
  const h = lockup === 'compact' ? Math.round(size * 0.85) : size;
  return (
    <View style={styles.row} accessible accessibilityLabel={BRAND.name}>
      <BeaconMark size={h} surface={surface} variant={variant} />
      {/* As in the reference: the wordmark starts under the beam's tail and sits on the base line. */}
      <View style={[styles.textCol, { marginLeft: -Math.round(h * 0.28), paddingBottom: Math.round(h * 0.1) }]}>
        <Wordmark size={Math.round(h * (lockup === 'compact' ? 0.62 : 0.66))} surface={surface} variant={variant} />
        {showTagline ? <Text style={[styles.tagline, { color: surface === 'dark' ? colors.onInkMuted : colors.textMuted }]}>{BRAND.tagline}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end' },
  textCol: { flexShrink: 1 },
  word: { fontWeight: '800', letterSpacing: -0.5 },
  tagline: { fontSize: t.caption.size, lineHeight: t.caption.line },
});
