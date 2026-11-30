import { useId, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useAppearance } from '@/theme/appearance';
import type { gradients } from '@/theme/tokens';

/**
 * A surface painted with one of the token gradients (SVG, so it works on web, Android and iOS without another
 * dependency). Children render above it. Text on a gradient must use colours that meet contrast on BOTH stops.
 */
export function GradientSurface({ name = 'brand', angle = 'diagonal', style, children }: {
  name?: keyof typeof gradients;
  angle?: 'diagonal' | 'vertical' | 'horizontal';
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const id = `fhg-${name}-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [from, to] = useAppearance().gradients[name]; // follows the active theme and mode
  const end = angle === 'vertical' ? { x2: '0', y2: '1' } : angle === 'horizontal' ? { x2: '1', y2: '0' } : { x2: '1', y2: '1' };
  return (
    <View style={[styles.wrap, style]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" {...end}>
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { overflow: 'hidden' } });
