import { View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { useAppearance } from '@/theme/appearance';

/**
 * Original Workola illustration ("connected work"): a profile card, a job card and a delivered-work card joined by a
 * path of nodes. Abstract shapes only (no real people, logos or data). Decorative: hidden from assistive technology.
 */
export function ConnectedWorkIllustration({ width = 360 }: { width?: number }) {
  const h = Math.round(width * 0.78);
  const colors = useAppearance().palette; // SVG attributes need real colour values, not CSS variables
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width, height: h }}>
      <Svg width={width} height={h} viewBox="0 0 360 280">
        <Circle cx="300" cy="50" r="70" fill={colors.accentOnInk} opacity={0.12} />
        <Circle cx="60" cy="240" r="90" fill={colors.indigo} opacity={0.14} />
        <Path d="M70 92 C 140 92, 140 168, 190 168 S 260 120, 292 210" stroke={colors.accentOnInk} strokeWidth={3} strokeDasharray="2 9" strokeLinecap="round" fill="none" opacity={0.7} />
        <G>
          <Rect x="22" y="40" width="130" height="104" rx="18" fill={colors.onInk} opacity={0.96} />
          <Circle cx="56" cy="76" r="18" fill={colors.coralTint} />
          <Circle cx="56" cy="70" r="7" fill={colors.coral} />
          <Path d="M43 90 a13 10 0 0 1 26 0" fill={colors.coral} />
          <Rect x="84" y="64" width="54" height="9" rx="4.5" fill={colors.text} opacity={0.85} />
          <Rect x="84" y="80" width="38" height="7" rx="3.5" fill={colors.textMuted} opacity={0.5} />
          <Rect x="38" y="108" width="34" height="18" rx="9" fill={colors.accentTint} />
          <Rect x="78" y="108" width="44" height="18" rx="9" fill={colors.tealTint} />
        </G>
        <G>
          <Rect x="170" y="112" width="160" height="96" rx="18" fill={colors.onInk} opacity={0.96} />
          <Rect x="188" y="130" width="30" height="30" rx="9" fill={colors.accent} />
          <Path d="M196 141 h14 v12 h-14z M200 141 v-3 h6 v3" stroke={colors.onAccent} strokeWidth={2} fill="none" />
          <Rect x="228" y="132" width="78" height="9" rx="4.5" fill={colors.text} opacity={0.85} />
          <Rect x="228" y="148" width="52" height="7" rx="3.5" fill={colors.textMuted} opacity={0.5} />
          <Rect x="188" y="176" width="58" height="16" rx="8" fill={colors.goldTint} />
          <Rect x="252" y="176" width="58" height="16" rx="8" fill={colors.accentTint} />
        </G>
        <G>
          <Rect x="236" y="226" width="96" height="44" rx="14" fill={colors.onInk} opacity={0.96} />
          <Circle cx="258" cy="248" r="11" fill={colors.teal} />
          <Path d="M253 248 l4 4 l7 -8" stroke={colors.onAccent} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <Rect x="276" y="241" width="44" height="7" rx="3.5" fill={colors.text} opacity={0.8} />
          <Rect x="276" y="253" width="30" height="6" rx="3" fill={colors.textMuted} opacity={0.5} />
        </G>
        <Circle cx="70" cy="92" r="6" fill={colors.gold} />
        <Circle cx="190" cy="168" r="6" fill={colors.coral} />
        <Circle cx="292" cy="210" r="6" fill={colors.teal} />
      </Svg>
    </View>
  );
}
