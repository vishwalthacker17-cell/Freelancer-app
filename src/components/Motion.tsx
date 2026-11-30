// Purposeful motion (Prompt 3). Web: CSS keyframes in webGlobals.ts, attached with React Native Web's dataSet
// (data-fh-* attributes); the global prefers-reduced-motion rule disables them. Native: a short timed fade/slide that
// is skipped when the system "reduce motion" setting is on. Nothing here loops or delays a user's action.
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Platform, type StyleProp, type ViewStyle } from 'react-native';

import { motion } from '@/theme/tokens';

type MotionKey = 'fhAnim' | 'fhShell' | 'fhHover' | 'fhPress' | 'fhNav' | 'fhIndicator' | 'fhProgress' | 'fhTab' | 'fhShimmer';

/**
 * Props to spread on a View/Pressable to attach web-only motion hooks: fhAnim (enter | pop | sheet | fade | bump),
 * fhHover ("lift"), fhPress, fhNav, fhIndicator, fhProgress, fhTab, fhShimmer. Returns {} on native.
 */
export function webMotion(data: Partial<Record<MotionKey, string>>): object {
  // React Native Web forwards `dataSet` as data-* attributes; React Native's own types do not declare it.
  return Platform.OS === 'web' ? { dataSet: data } : {};
}

function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (alive) setReduce(v);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/** Fade and rise in once on mount (page content, cards). 250ms; instant when reduced motion is requested. */
export function FadeIn({ children, style, delay = 0 }: { children: ReactNode; style?: StyleProp<ViewStyle>; delay?: number }) {
  const reduce = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(Platform.OS === 'web' ? 1 : 0));
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (reduce) {
      progress.setValue(1);
      return;
    }
    Animated.timing(progress, { toValue: 1, duration: motion.slow, delay, useNativeDriver: true }).start();
  }, [reduce, delay, progress]);
  if (Platform.OS === 'web') {
    return <Animated.View style={style} {...webMotion({ fhAnim: 'enter' })}>{children}</Animated.View>;
  }
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  return <Animated.View style={[style, { opacity: progress, transform: [{ translateY }] }]}>{children}</Animated.View>;
}
